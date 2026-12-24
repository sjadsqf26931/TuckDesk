use std::path::Path;
use rusqlite::{params, Connection, Result};
use serde::{Deserialize, Serialize};

use crate::core::card::{CardKind, CardLocation, CardPayload, DrawerBox, DrawerCard};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceInfo {
    pub id: String,
    pub name: String,
    pub sort_order: i64,
    pub created_at: i64,
}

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

            CREATE TABLE IF NOT EXISTS boxes (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                pile_x REAL NOT NULL DEFAULT 36.0,
                pile_y REAL NOT NULL DEFAULT 36.0,
                z_index INTEGER NOT NULL DEFAULT 1,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cards (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                kind TEXT NOT NULL,
                location TEXT NOT NULL,
                workspace_id TEXT,
                box_id TEXT,
                box_entered_at INTEGER,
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
        let _ = conn.execute("ALTER TABLE cards ADD COLUMN box_id TEXT", []);
        let _ = conn.execute("ALTER TABLE cards ADD COLUMN box_entered_at INTEGER", []);
        let _ = conn.execute("CREATE INDEX IF NOT EXISTS idx_cards_box_id ON cards (box_id)", []);

        // Ensure default workspace always exists
        let now_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0);
        let _ = conn.execute(
            "INSERT OR IGNORE INTO workspaces (id, name, sort_order, created_at) VALUES ('default', '默认工作区', 0, ?1)",
            params![now_ms],
        );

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
            box_id: row.get(16)?,
            box_entered_at: row.get(17)?,
        })
    }

    pub fn list_cards(&self) -> Result<Vec<DrawerCard>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, kind, location, workspace_id, sort_order,
                    pile_x, pile_y, z_index, rotation, scale,
                    created_at, updated_at, is_starred, expires_at, payload_json,
                    box_id, box_entered_at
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
                    created_at, updated_at, is_starred, expires_at, payload_json,
                    box_id, box_entered_at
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
                created_at, updated_at, is_starred, expires_at, payload_json,
                box_id, box_entered_at
            )
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)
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
                payload_json = excluded.payload_json,
                box_id = excluded.box_id,
                box_entered_at = excluded.box_entered_at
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
                card.box_id,
                card.box_entered_at,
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

    pub fn list_workspaces(&self) -> Result<Vec<WorkspaceInfo>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, sort_order, created_at
             FROM workspaces
             ORDER BY sort_order ASC, created_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(WorkspaceInfo {
                id: row.get(0)?,
                name: row.get(1)?,
                sort_order: row.get(2)?,
                created_at: row.get(3)?,
            })
        })?;
        let mut result = Vec::new();
        for ws in rows {
            result.push(ws?);
        }
        Ok(result)
    }

    pub fn create_workspace(&self, id: &str, name: &str, created_at: i64) -> Result<WorkspaceInfo> {
        let next_order: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM workspaces",
                [],
                |row| row.get(0),
            )
            .unwrap_or(1);
        self.conn.execute(
            "INSERT INTO workspaces (id, name, sort_order, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![id, name, next_order, created_at],
        )?;
        Ok(WorkspaceInfo {
            id: id.to_string(),
            name: name.to_string(),
            sort_order: next_order,
            created_at,
        })
    }

    pub fn rename_workspace(&self, id: &str, name: &str) -> Result<()> {
        self.conn.execute(
            "UPDATE workspaces SET name = ?1 WHERE id = ?2",
            params![name, id],
        )?;
        Ok(())
    }

    pub fn delete_workspace(&self, id: &str) -> Result<()> {
        if id == "default" {
            return Ok(());
        }
        // Safely migrate any cards in this workspace back to "default" so no user data is lost
        self.conn.execute(
            "UPDATE cards SET workspace_id = 'default' WHERE workspace_id = ?1",
            params![id],
        )?;
        self.conn
            .execute("DELETE FROM workspaces WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn move_cards_to_workspace(&self, card_ids: &[String], workspace_id: &str) -> Result<usize> {
        let mut moved = 0usize;
        for id in card_ids {
            if let Ok(n) = self.conn.execute(
                "UPDATE cards SET workspace_id = ?1 WHERE id = ?2",
                params![workspace_id, id],
            ) {
                moved += n;
            }
        }
        Ok(moved)
    }

    pub fn list_boxes(&self) -> Result<Vec<DrawerBox>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, pile_x, pile_y, z_index, created_at, updated_at
             FROM boxes
             ORDER BY z_index ASC, created_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(DrawerBox {
                id: row.get(0)?,
                name: row.get(1)?,
                pile_x: row.get(2)?,
                pile_y: row.get(3)?,
                z_index: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })?;
        let mut result = Vec::new();
        for b in rows {
            result.push(b?);
        }
        Ok(result)
    }

    pub fn upsert_box(&self, b: &DrawerBox) -> Result<()> {
        self.conn.execute(
            r#"
            INSERT INTO boxes (id, name, pile_x, pile_y, z_index, created_at, updated_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                pile_x = excluded.pile_x,
                pile_y = excluded.pile_y,
                z_index = excluded.z_index,
                updated_at = excluded.updated_at
            "#,
            params![
                b.id,
                b.name,
                b.pile_x,
                b.pile_y,
                b.z_index,
                b.created_at,
                b.updated_at,
            ],
        )?;
        Ok(())
    }

    pub fn rename_box(&self, id: &str, name: &str, updated_at: i64) -> Result<()> {
        self.conn.execute(
            "UPDATE boxes SET name = ?1, updated_at = ?2 WHERE id = ?3",
            params![name, updated_at, id],
        )?;
        Ok(())
    }

    pub fn move_box(&self, id: &str, pile_x: f64, pile_y: f64, z_index: i64, updated_at: i64) -> Result<()> {
        self.conn.execute(
            "UPDATE boxes SET pile_x = ?1, pile_y = ?2, z_index = ?3, updated_at = ?4 WHERE id = ?5",
            params![pile_x, pile_y, z_index, updated_at, id],
        )?;
        Ok(())
    }

    pub fn assign_cards_to_box(
        &self,
        card_ids: &[String],
        box_id: Option<&str>,
        entered_at: Option<i64>,
        updated_at: i64,
    ) -> Result<usize> {
        let mut updated = 0usize;
        for id in card_ids {
            if let Ok(n) = self.conn.execute(
                "UPDATE cards SET box_id = ?1, box_entered_at = ?2, updated_at = ?3 WHERE id = ?4",
                params![box_id, entered_at, updated_at, id],
            ) {
                updated += n;
            }
        }
        Ok(updated)
    }

    /// Dissolve a Box: release all contained cards back onto the drawer (preserving created_at) and delete the Box.
    pub fn dissolve_box(&self, id: &str, updated_at: i64) -> Result<()> {
        self.conn.execute(
            "UPDATE cards SET box_id = NULL, box_entered_at = NULL, updated_at = ?1 WHERE box_id = ?2",
            params![updated_at, id],
        )?;
        self.conn.execute("DELETE FROM boxes WHERE id = ?1", params![id])?;
        Ok(())
    }

    /// Flush all WAL frames into the main database file before copying/migrating.
    pub fn checkpoint_wal(&self) {
        let _ = self.conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    }
}
