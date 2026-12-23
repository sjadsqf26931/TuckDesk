use std::path::Path;
use rusqlite::{params, Connection, Result};

use crate::core::card::{CardKind, CardLocation, CardPayload, DrawerCard};

pub struct DrawerDatabase {
    conn: Connection,
}

impl DrawerDatabase {
    pub fn open(path: &Path) -> Result<Self> {
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;

        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS workspaces (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cards (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                kind TEXT NOT NULL,
                location TEXT NOT NULL,
                workspace_id TEXT,
                sort_order INTEGER NOT NULL DEFAULT 0,
                pile_x REAL NOT NULL DEFAULT 28.0,
                pile_y REAL NOT NULL DEFAULT 28.0,
                z_index INTEGER NOT NULL DEFAULT 1,
                rotation REAL NOT NULL DEFAULT 0.0,
                scale REAL NOT NULL DEFAULT 1.0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                is_starred INTEGER NOT NULL DEFAULT 0,
                expires_at INTEGER,
                payload_json TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_cards_location_order
                ON cards (location, z_index);
            "#,
        )?;

        // Safe column migration for existing V0.1 DBs
        let _ = conn.execute("ALTER TABLE cards ADD COLUMN pile_x REAL NOT NULL DEFAULT 28.0", []);
        let _ = conn.execute("ALTER TABLE cards ADD COLUMN pile_y REAL NOT NULL DEFAULT 28.0", []);
        let _ = conn.execute("ALTER TABLE cards ADD COLUMN z_index INTEGER NOT NULL DEFAULT 1", []);
        let _ = conn.execute("ALTER TABLE cards ADD COLUMN rotation REAL NOT NULL DEFAULT 0.0", []);
        let _ = conn.execute("ALTER TABLE cards ADD COLUMN scale REAL NOT NULL DEFAULT 1.0", []);

        Ok(Self { conn })
    }

    fn row_to_card(row: &rusqlite::Row<'_>) -> rusqlite::Result<DrawerCard> {
        let kind_str: String = row.get(2)?;
        let loc_str: String = row.get(3)?;
        let payload_str: String = row.get(15)?;

        let kind: CardKind =
            serde_json::from_str(&format!("\"{kind_str}\"")).unwrap_or(CardKind::Pin);
        let location: CardLocation =
            serde_json::from_str(&format!("\"{loc_str}\"")).unwrap_or(CardLocation::Drawer);
        let payload: CardPayload =
            serde_json::from_str(&payload_str).unwrap_or(CardPayload::DropText {
                content: String::new(),
                is_url: false,
                icon_hash: None,
            });

        Ok(DrawerCard {
            id: row.get(0)?,
            title: row.get(1)?,
            kind,
            location,
            workspace_id: row.get(4)?,
            sort_order: row.get(5)?,
            pile_x: row.get(6)?,
            pile_y: row.get(7)?,
            z_index: row.get(8)?,
            rotation: row.get(9)?,
            scale: row.get::<_, f64>(10).unwrap_or(1.0).clamp(1.0, 2.2),
            created_at: row.get(11)?,
            updated_at: row.get(12)?,
            is_starred: row.get::<_, i64>(13)? != 0,
            expires_at: row.get(14)?,
            payload,
        })
    }

    pub fn list_cards(&self) -> Result<Vec<DrawerCard>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, kind, location, workspace_id, sort_order,
                    pile_x, pile_y, z_index, rotation, scale,
                    created_at, updated_at, is_starred, expires_at, payload_json
             FROM cards
             ORDER BY z_index ASC, created_at ASC",
        )?;

        let rows = stmt.query_map([], Self::row_to_card)?;

        let mut result = Vec::new();
        for card in rows {
            result.push(card?);
        }
        Ok(result)
    }

    pub fn get_card(&self, id: &str) -> Result<Option<DrawerCard>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, kind, location, workspace_id, sort_order,
                    pile_x, pile_y, z_index, rotation, scale,
                    created_at, updated_at, is_starred, expires_at, payload_json
             FROM cards
             WHERE id = ?1",
        )?;
        let mut rows = stmt.query_map(params![id], Self::row_to_card)?;
        match rows.next() {
            Some(res) => Ok(Some(res?)),
            None => Ok(None),
        }
    }

    pub fn upsert_card(&self, card: &DrawerCard) -> Result<()> {
        let kind = match card.kind {
            CardKind::Pin => "pin",
            CardKind::Drop => "drop",
            CardKind::Window => "window",
            CardKind::Action => "action",
        };
        let location = match card.location {
            CardLocation::Drawer => "drawer",
            CardLocation::Desktop => "desktop",
            CardLocation::Workspace => "workspace",
        };
        let payload_json =
            serde_json::to_string(&card.payload).unwrap_or_else(|_| "{}".to_string());

        self.conn.execute(
            r#"
            INSERT INTO cards (
                id, title, kind, location, workspace_id, sort_order,
                pile_x, pile_y, z_index, rotation, scale,
                created_at, updated_at, is_starred, expires_at, payload_json
            )
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                kind = excluded.kind,
                location = excluded.location,
                workspace_id = excluded.workspace_id,
                sort_order = excluded.sort_order,
                pile_x = excluded.pile_x,
                pile_y = excluded.pile_y,
                z_index = excluded.z_index,
                rotation = excluded.rotation,
                scale = excluded.scale,
                updated_at = excluded.updated_at,
                is_starred = excluded.is_starred,
                expires_at = excluded.expires_at,
                payload_json = excluded.payload_json
            "#,
            params![
                card.id,
                card.title,
                kind,
                location,
                card.workspace_id,
                card.sort_order,
                card.pile_x,
                card.pile_y,
                card.z_index,
                card.rotation,
                card.scale.clamp(1.0, 2.2),
                card.created_at,
                card.updated_at,
                if card.is_starred { 1 } else { 0 },
                card.expires_at,
                payload_json,
            ],
        )?;

        Ok(())
    }

    pub fn delete_card(&self, id: &str) -> Result<()> {
        self.conn.execute("DELETE FROM cards WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn reorder_cards(&mut self, ordered_ids: &[String]) -> Result<()> {
        let tx = self.conn.transaction()?;
        for (idx, id) in ordered_ids.iter().enumerate() {
            tx.execute(
                "UPDATE cards SET sort_order = ?1 WHERE id = ?2",
                params![idx as i64, id],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn get_setting(&self, key: &str) -> Option<String> {
        self.conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
            .ok()
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    /// Flush all WAL frames into the main database file before copying/migrating.
    pub fn checkpoint_wal(&self) {
        let _ = self.conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    }
}
