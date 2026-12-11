import hashlib
import os
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

DB_PATH = Path(os.getenv("DATABASE_PATH", str(Path(__file__).parent / "radmir.db")))
SESSION_DAYS = 7

SCHEMA = """
CREATE TABLE IF NOT EXISTS categories (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL REFERENCES categories(id),
    brand       TEXT NOT NULL,
    name        TEXT NOT NULL,
    price       INTEGER NOT NULL CHECK (price > 0),
    in_stock    INTEGER NOT NULL DEFAULT 1 CHECK (in_stock IN (0, 1)),
    featured    INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
    image       TEXT NOT NULL,
    description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_specs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    value      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    status     TEXT NOT NULL DEFAULT 'new',
    total      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    qty        INTEGER NOT NULL CHECK (qty > 0),
    price      INTEGER NOT NULL
);
"""

CATEGORIES = [
    ("laptop", "Ноутбуки"),
    ("phone", "Смартфоны"),
    ("buds", "Беспроводные наушники"),
    ("watch", "Смарт-часы и браслеты"),
    ("monitor", "Мониторы"),
]

# категория, бренд, название, цена, в наличии, на главной, файл фото, описание, характеристики
PRODUCTS = [
    ("laptop", "Lenovo", "Ноутбук Lenovo ThinkPad E16 Gen2 серый", 54990, 1, 1, "laptop1.png",
     "Ноутбук с 16-дюймовым экраном для учёбы и работы.",
     [("Производитель", "Lenovo"), ("Диагональ экрана", '16"'), ("Цвет", "серый")]),
    ("laptop", "Apple", "Ноутбук Apple MacBook Air M5 серебристый", 129990, 0, 1, "laptop2.png",
     "Тонкий ноутбук Apple с экраном 13,6 дюйма на процессоре M5.",
     [("Производитель", "Apple"), ("Диагональ экрана", '13.6"'), ("Процессор", "Apple M5"), ("Цвет", "серебристый")]),
    ("laptop", "HONOR", "Ноутбук HONOR MagicBook X16 AMD 2025 серый", 59990, 1, 0, "laptop3.png",
     "Ноутбук с экраном 16 дюймов на платформе AMD, модель 2025 года.",
     [("Производитель", "HONOR"), ("Диагональ экрана", '16"'), ("Платформа", "AMD"), ("Год выпуска", "2025"), ("Цвет", "серый")]),
    ("phone", "Apple", "Смартфон Apple iPhone 17 256 ГБ черный", 89990, 1, 1, "phone1.png",
     "Смартфон Apple с экраном 6,3 дюйма и памятью 256 ГБ.",
     [("Производитель", "Apple"), ("Диагональ экрана", '6.3"'), ("Встроенная память", "256 ГБ"), ("Цвет", "чёрный")]),
    ("phone", "Samsung", "Смартфон Samsung Galaxy A57 256 ГБ серый", 44990, 1, 1, "phone2.png",
     "Смартфон Samsung с экраном 6,7 дюйма и памятью 256 ГБ.",
     [("Производитель", "Samsung"), ("Диагональ экрана", '6.7"'), ("Встроенная память", "256 ГБ"), ("Цвет", "серый")]),
    ("phone", "HONOR", "Смартфон HONOR 600 256 ГБ черный", 34990, 1, 0, "phone3.png",
     "Смартфон HONOR с экраном 6,57 дюйма и памятью 256 ГБ.",
     [("Производитель", "HONOR"), ("Диагональ экрана", '6.57"'), ("Встроенная память", "256 ГБ"), ("Цвет", "чёрный")]),
    ("buds", "Red Square", "Беспроводные/проводные наушники Red Square IO Graphite 2 Pro черный 2025", 7990, 0, 1, "buds1.png",
     "Наушники, которые работают и по беспроводному соединению, и по проводу.",
     [("Производитель", "Red Square"), ("Подключение", "беспроводное и проводное"), ("Год выпуска", "2025"), ("Цвет", "чёрный")]),
    ("buds", "ARDOR", "Беспроводные/проводные наушники ARDOR GAMING Edge Wireless белый 2025", 4990, 1, 0, "buds2.png",
     "Игровые наушники с беспроводным и проводным подключением.",
     [("Производитель", "ARDOR"), ("Подключение", "беспроводное и проводное"), ("Год выпуска", "2025"), ("Цвет", "белый")]),
    ("watch", "Apple", "Смарт-часы Apple Watch SE 3 40 mm", 24990, 1, 1, "watch1.png",
     "Смарт-часы Apple с корпусом 40 мм.",
     [("Производитель", "Apple"), ("Размер корпуса", "40 мм")]),
    ("monitor", "Xiaomi", 'Монитор Xiaomi A24i 23.8" черный', 10990, 1, 0, "monitor1.png",
     "Монитор с диагональю 23,8 дюйма для дома и учёбы.",
     [("Производитель", "Xiaomi"), ("Диагональ экрана", '23.8"'), ("Цвет", "чёрный")]),
    ("monitor", "Samsung", 'Монитор Samsung Odyssey G4 25" черный', 27990, 1, 0, "monitor2.png",
     "Игровой монитор из серии Odyssey с диагональю 25 дюймов.",
     [("Производитель", "Samsung"), ("Диагональ экрана", '25"'), ("Цвет", "чёрный")]),
    ("monitor", "Dell", 'Монитор Dell UltraSharp U2723QE 27" серебристый', 54990, 1, 0, "monitor3.png",
     "Монитор Dell серии UltraSharp с диагональю 27 дюймов.",
     [("Производитель", "Dell"), ("Диагональ экрана", '27"'), ("Цвет", "серебристый")]),
]

SQL_PRODUCTS_ALL = """
    SELECT p.id, p.brand, p.name, p.price, p.in_stock, p.image, p.description,
           c.code AS category, c.name AS category_name
    FROM products p JOIN categories c ON c.id = p.category_id
    ORDER BY p.id
"""

SQL_PRODUCTS_FEATURED = """
    SELECT p.id, p.brand, p.name, p.price, p.in_stock, p.image, p.description,
           c.code AS category, c.name AS category_name
    FROM products p JOIN categories c ON c.id = p.category_id
    WHERE p.featured = 1
    ORDER BY p.id
"""

SQL_PRODUCT_ONE = """
    SELECT p.id, p.brand, p.name, p.price, p.in_stock, p.image, p.description,
           c.code AS category, c.name AS category_name
    FROM products p JOIN categories c ON c.id = p.category_id
    WHERE p.id = ?
"""


def connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def hash_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()

def init_db():
    conn = connect()
    conn.executescript(SCHEMA)
    count = conn.execute("SELECT COUNT(*) FROM products").fetchone()[0]
    if count == 0:
        fill_catalog(conn)
    conn.commit()
    conn.close()


def fill_catalog(conn):
    for code, name in CATEGORIES:
        conn.execute("INSERT INTO categories (code, name) VALUES (?, ?)", (code, name))

    for category, brand, name, price, in_stock, featured, image, description, specs in PRODUCTS:
        category_id = conn.execute(
            "SELECT id FROM categories WHERE code = ?", (category,)
        ).fetchone()["id"]
        cursor = conn.execute(
            "INSERT INTO products (category_id, brand, name, price, in_stock, featured, image, description) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (category_id, brand, name, price, in_stock, featured, image, description),
        )
        for spec_name, spec_value in specs + [("Гарантия магазина", "12 месяцев")]:
            conn.execute(
                "INSERT INTO product_specs (product_id, name, value) VALUES (?, ?, ?)",
                (cursor.lastrowid, spec_name, spec_value),
            )


def product_to_dict(row):
    product = dict(row)
    product["in_stock"] = bool(product["in_stock"])
    return product


def list_products(conn, featured_only=False):
    sql = SQL_PRODUCTS_FEATURED if featured_only else SQL_PRODUCTS_ALL
    return [product_to_dict(row) for row in conn.execute(sql).fetchall()]


def get_product(conn, product_id):
    row = conn.execute(SQL_PRODUCT_ONE, (product_id,)).fetchone()
    if row is None:
        return None
    product = product_to_dict(row)
    specs = conn.execute(
        "SELECT name, value FROM product_specs WHERE product_id = ? ORDER BY id", (product_id,)
    ).fetchall()
    product["specs"] = [dict(spec) for spec in specs]
    return product
def create_user(conn, name, email, password_hash):
    try:
        cursor = conn.execute(
            "INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
            (name, email, password_hash, now_iso()),
        )
    except sqlite3.IntegrityError:
        raise ValueError("Пользователь с такой почтой уже зарегистрирован")
    conn.commit()
    return cursor.lastrowid
def find_user_by_email(conn, email):
    return conn.execute(
        "SELECT id, name, email, password_hash FROM users WHERE email = ?", (email,)
    ).fetchone()
def create_session(conn, user_id):
    token = secrets.token_urlsafe(32)
    conn.execute(
        "INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)",
        (hash_token(token), user_id, now_iso()),
    )
    conn.commit()
    return token
def find_user_by_token(conn, token):
    oldest = (datetime.now(timezone.utc) - timedelta(days=SESSION_DAYS)).isoformat(timespec="seconds")
    row = conn.execute(
        "SELECT u.id, u.name, u.email, u.created_at "
        "FROM sessions s JOIN users u ON u.id = s.user_id "
        "WHERE s.token_hash = ? AND s.created_at > ?",
        (hash_token(token), oldest),
    ).fetchone()
    return dict(row) if row else None
def delete_session(conn, token):
    conn.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(token),))
    conn.commit()
def create_order(conn, user_id, items):
    lines = []
    total = 0
    for product_id, qty in items:
        product = conn.execute(
            "SELECT id, price FROM products WHERE id = ?", (product_id,)
        ).fetchone()
        if product is None:
            raise ValueError("Товар с номером " + str(product_id) + " не найден")
        lines.append((product["id"], qty, product["price"]))
        total += qty * product["price"]

    cursor = conn.execute(
        "INSERT INTO orders (user_id, created_at, status, total) VALUES (?, ?, 'new', ?)",
        (user_id, now_iso(), total),
    )
    order_id = cursor.lastrowid
    for product_id, qty, price in lines:
        conn.execute(
            "INSERT INTO order_items (order_id, product_id, qty, price) VALUES (?, ?, ?, ?)",
            (order_id, product_id, qty, price),
        )
    conn.commit()
    return order_id, total
def list_orders(conn, user_id):
    orders = conn.execute(
        "SELECT id, created_at, status, total FROM orders WHERE user_id = ? ORDER BY id DESC",
        (user_id,),
    ).fetchall()
    result = []
    for order in orders:
        items = conn.execute(
            "SELECT p.name, oi.qty, oi.price "
            "FROM order_items oi JOIN products p ON p.id = oi.product_id "
            "WHERE oi.order_id = ? ORDER BY oi.id",
            (order["id"],),
        ).fetchall()
        data = dict(order)
        data["items"] = [dict(item) for item in items]
        result.append(data)
    return result
