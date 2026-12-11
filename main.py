import os
from pathlib import Path

from dotenv import load_dotenv
load_dotenv()

import bcrypt
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import database

COOKIE_NAME = "session"
EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
MAX_PASSWORD_BYTES = 72  # ограничение алгоритма bcrypt

app = FastAPI(title="Radmir E")
database.init_db()

class RegisterData(BaseModel):
    name: str = Field(min_length=2, max_length=40)
    email: str = Field(pattern=EMAIL_PATTERN, max_length=100)
    password: str = Field(min_length=8, max_length=72)


class LoginData(BaseModel):
    email: str = Field(max_length=100)
    password: str = Field(max_length=72)


class OrderItem(BaseModel):
    product_id: int = Field(ge=1)
    qty: int = Field(ge=1, le=99)


class OrderData(BaseModel):
    items: list[OrderItem] = Field(min_length=1, max_length=50)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, error: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": "Некорректные данные запроса. Проверьте заполненные поля."},
    )


def get_db():
    conn = database.connect()
    try:
        yield conn
    finally:
        conn.close()


def get_current_user(request: Request, conn=Depends(get_db)):
    token = request.cookies.get(COOKIE_NAME)
    user = database.find_user_by_token(conn, token) if token else None
    if user is None:
        raise HTTPException(status_code=401, detail="Войдите в аккаунт")
    return user


def start_session(response: Response, conn, user_id: int):
    token = database.create_session(conn, user_id)
    response.set_cookie(
        COOKIE_NAME,
        token,
        httponly=True,
        samesite="lax",
        secure=os.getenv("COOKIE_SECURE", "false").lower() == "true",
        max_age=database.SESSION_DAYS * 24 * 3600,
    )


def password_too_long(password: str) -> bool:
    return len(password.encode("utf-8")) > MAX_PASSWORD_BYTES

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/api/products")
def products_list(featured: int = 0, conn=Depends(get_db)):
    return database.list_products(conn, featured == 1)


@app.get("/api/products/{product_id}")
def product_detail(product_id: int, conn=Depends(get_db)):
    product = database.get_product(conn, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Товар не найден")
    return product


@app.post("/api/register", status_code=201)
def register(data: RegisterData, response: Response, conn=Depends(get_db)):
    name = data.name.strip()
    email = data.email.strip().lower()
    if len(name) < 2:
        raise HTTPException(status_code=422, detail="Имя слишком короткое")
    if password_too_long(data.password):
        raise HTTPException(status_code=422, detail="Пароль слишком длинный: не больше 72 байт")

    password_hash = bcrypt.hashpw(data.password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
    try:
        user_id = database.create_user(conn, name, email, password_hash)
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error))

    start_session(response, conn, user_id)
    return {"id": user_id, "name": name, "email": email}


@app.post("/api/login")
def login(data: LoginData, response: Response, conn=Depends(get_db)):
    email = data.email.strip().lower()
    user = database.find_user_by_email(conn, email)
    password_ok = (
        user is not None
        and not password_too_long(data.password)
        and bcrypt.checkpw(data.password.encode("utf-8"), user["password_hash"].encode("utf-8"))
    )
    if not password_ok:
        raise HTTPException(status_code=401, detail="Неверная почта или пароль")

    start_session(response, conn, user["id"])
    return {"id": user["id"], "name": user["name"], "email": user["email"]}


@app.post("/api/logout")
def logout(request: Request, response: Response, conn=Depends(get_db)):
    token = request.cookies.get(COOKIE_NAME)
    if token:
        database.delete_session(conn, token)
    response.delete_cookie(COOKIE_NAME)
    return {"ok": True}

@app.get("/api/me")
def me(user=Depends(get_current_user)):
    return user


@app.get("/api/orders")
def my_orders(user=Depends(get_current_user), conn=Depends(get_db)):
    return database.list_orders(conn, user["id"])


@app.post("/api/orders", status_code=201)
def create_order(data: OrderData, user=Depends(get_current_user), conn=Depends(get_db)):
    items = [(item.product_id, item.qty) for item in data.items]
    try:
        order_id, total = database.create_order(conn, user["id"], items)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    return {"order_id": order_id, "total": total}

app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True), name="static")
