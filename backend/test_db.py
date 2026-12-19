
from sqlalchemy import text
from app import create_app, db

app = create_app()

with app.app_context():
    try:
        db.session.execute(text("SELECT 1"))
        print("SUCCESS: Civexa connected to MySQL!")
        print("Database:", db.engine.url.database)
    except Exception as e:
        print("DATABASE CONNECTION FAILED:")
        print(e)
