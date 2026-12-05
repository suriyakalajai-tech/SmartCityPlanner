"""Small SQLite persistence layer. No personal user profiles are stored."""
import json
import os
import sqlite3
from pathlib import Path
from datetime import datetime, timezone

DATA_DIR = Path(os.environ.get('DATA_DIR', Path(__file__).parent / 'instance'))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / 'smartcity.db'


def connect():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    return db


def init_db():
    with connect() as db:
        db.executescript('''
        CREATE TABLE IF NOT EXISTS analyses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            module TEXT NOT NULL,
            title TEXT NOT NULL,
            input_json TEXT NOT NULL,
            result_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS scenarios (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            baseline_analysis_id INTEGER,
            scenario_analysis_id INTEGER,
            created_at TEXT NOT NULL,
            FOREIGN KEY(baseline_analysis_id) REFERENCES analyses(id),
            FOREIGN KEY(scenario_analysis_id) REFERENCES analyses(id)
        );
        ''')


def save_analysis(module, title, inputs, result):
    with connect() as db:
        cur = db.execute(
            'INSERT INTO analyses(module,title,input_json,result_json,created_at) VALUES(?,?,?,?,?)',
            (module, title, json.dumps(inputs), json.dumps(result), datetime.now(timezone.utc).isoformat())
        )
        return cur.lastrowid


def get_analyses(limit=100):
    with connect() as db:
        rows = db.execute('SELECT * FROM analyses ORDER BY id DESC LIMIT ?', (limit,)).fetchall()
    return [dict(row) for row in rows]


def get_analysis(analysis_id):
    with connect() as db:
        row = db.execute('SELECT * FROM analyses WHERE id=?', (analysis_id,)).fetchone()
    return dict(row) if row else None
