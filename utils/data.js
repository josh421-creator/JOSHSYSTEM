import path from "path";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let db;

const dataCache = {
    userData: [],
    groupData: []
};

export async function initSQLite() {
    const dbPath = process.env.SQLITE_PATH || path.join(__dirname, "data", "data.sqlite");
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new DatabaseSync(dbPath);

    const tables = {
        userData: `CREATE TABLE IF NOT EXISTS userData (
      id TEXT PRIMARY KEY,
      banned INTEGER DEFAULT 0,
      name TEXT,
      exp INTEGER DEFAULT 0,
      money INTEGER DEFAULT 0,
      msgCount INTEGER DEFAULT 0,
      data TEXT
    )`,
        groupData: `CREATE TABLE IF NOT EXISTS groupData (
      id TEXT NOT NULL PRIMARY KEY,
      name TEXT,
      banned INTEGER DEFAULT 0,
      data TEXT
    )`
    };

    for (const sql of Object.values(tables)) {
        await runSQL(sql);
    }

    await runSQL("CREATE INDEX IF NOT EXISTS idx_userData_money_id ON userData(money DESC, id ASC)");
    await runSQL("DROP INDEX IF EXISTS idx_userData_money");
}

// The built-in database only accepts null, numbers, text and binary.
// This converts undefined and true/false so old code keeps working.
function cleanParams(params) {
    return params.map(p => {
        if (p === undefined) return null;
        if (typeof p === "boolean") return p ? 1 : 0;
        return p;
    });
}

function runSQL(sql, params = []) {
    return new Promise((resolve, reject) => {
        try {
            const result = db.prepare(sql).run(...cleanParams(params));
            resolve({
                lastID: Number(result.lastInsertRowid),
                changes: Number(result.changes)
            });
        } catch (err) {
            reject(err);
        }
    });
}

function allSQL(sql, params = []) {
    return new Promise((resolve, reject) => {
        try {
            const rows = db.prepare(sql).all(...cleanParams(params));
            resolve(rows.map(row => ({ ...row })));
        } catch (err) {
            reject(err);
        }
    });
}

async function loadTableFromDB(tableName) {
    try {
        const rows = await allSQL(`SELECT * FROM ${tableName}`);
        return rows.map(row => {
            if (row.data) {
                try {
                    let parsed = JSON.parse(row.data);
                    while (typeof parsed === "string")
                        parsed = JSON.parse(parsed);
                    row.data = parsed;
                } catch (e) {
                    row.data = {};
                }
            } else {
                row.data = {};
            }
            return row;
        });
    } catch (err) {
        if (err.message.includes("no such table")) return [];
        throw err;
    }
}

export async function getTable(tableName) {
    return await loadTableFromDB(tableName);
}

// Return only the requested leaderboard rows; the index avoids loading and sorting every user in JS.
export async function getTopUsersByMoney(limit = 10) {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 10)));
    return await allSQL(
        "SELECT id, name, money FROM userData ORDER BY money DESC, id ASC LIMIT ?",
        [safeLimit]
    );
}

// Keep telemetry row counts in SQLite instead of materializing both complete tables in memory.
export async function getTableCounts() {
    const rows = await allSQL(
        "SELECT (SELECT COUNT(*) FROM userData) AS users, (SELECT COUNT(*) FROM groupData) AS groups"
    );
    return {
        users: Number(rows[0]?.users) || 0,
        groups: Number(rows[0]?.groups) || 0
    };
}

export async function getUserData(userId) {
    const user = await allSQL("SELECT * FROM userData WHERE id = ?", [userId]);
    if (user.length > 0) {
        const userData = user[0];
        if (userData.data) {
            try {
                let parsed = JSON.parse(userData.data);
                while (typeof parsed === "string") parsed = JSON.parse(parsed);
                userData.data = parsed;
            } catch (e) {
                userData.data = {};
            }
        } else {
            userData.data = {};
        }
        return userData;
    }
    return {
        id: userId,
        money: 0,
        msgCount: 0,
        exp: 0,
        banned: 0,
        name: "",
        data: {}
    };
}

export async function getGroupData(groupId) {
    const group = await allSQL("SELECT * FROM groupData WHERE id = ?", [
        groupId
    ]);
    if (group.length > 0) {
        const groupData = group[0];
        if (groupData.data) {
            try {
                let parsed = JSON.parse(groupData.data);
                while (typeof parsed === "string") parsed = JSON.parse(parsed);
                groupData.data = parsed;
            } catch (e) {
                groupData.data = {};
            }
        } else {
            groupData.data = {};
        }
        return groupData;
    }
    return { id: groupId, name: "", banned: 0, data: {} };
}

export async function saveTable(tableName, data) {
    let insertSQL = "";
    let makeParams;

    if (tableName === "userData") {
        insertSQL = `
      INSERT INTO userData (id, banned, name, exp, money, msgCount, data)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        banned = excluded.banned,
        name = excluded.name,
        exp = excluded.exp,
        money = excluded.money,
        msgCount = excluded.msgCount,
        data = excluded.data
    `;
        makeParams = item => [
            item.id,
            item.banned ?? 0,
            item.name ?? "",
            item.exp ?? 0,
            item.money ?? 0,
            item.msgCount ?? 0,
            item.data && typeof item.data === "object"
                ? JSON.stringify(item.data)
                : item.data || "{}"
        ];
    } else if (tableName === "groupData") {
        insertSQL = `
      INSERT INTO groupData (id, name, banned, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        banned = excluded.banned,
        data = excluded.data
    `;
        makeParams = item => [
            item.id,
            item.name ?? "",
            item.banned ?? 0,
            item.data && typeof item.data === "object"
                ? JSON.stringify(item.data)
                : item.data || "{}"
        ];
    }

    if (!insertSQL || !makeParams) throw new Error(`Unsupported data table: ${tableName}`);
    if (!Array.isArray(data)) throw new TypeError("saveTable expects an array of rows.");
    if (!data.length) return;

    const statement = db.prepare(insertSQL);
    db.exec("BEGIN");
    try {
        for (const item of data) {
            statement.run(...cleanParams(makeParams(item)));
        }
        db.exec("COMMIT");
    } catch (error) {
        try { db.exec("ROLLBACK"); } catch {}
        throw error;
    }
}

export async function setUserBanned(userId, banned = true) {
    const user = await getUserData(userId);
    user.banned = banned ? 1 : 0;
    await saveTable("userData", [user]);
    return user;
}

export async function isUserBanned(userId) {
    const user = await getUserData(userId);
    return !!user.banned;
}

export async function setGroupBanned(groupId, banned = true) {
    const group = await getGroupData(groupId);
    group.banned = banned ? 1 : 0;
    await saveTable("groupData", [group]);
    return group;
}

export async function isGroupBanned(groupId) {
    const group = await allSQL(
        "SELECT banned FROM groupData WHERE id = ? LIMIT 1",
        [groupId]
    );
    return group.length > 0 ? !!group[0].banned : false;
}

export { dataCache };
export default {
    close,
    initSQLite,
    getTable,
    getUserData,
    getGroupData,
    saveTable,
    isGroupBanned,
    isUserBanned,
    setUserBanned,
    setGroupBanned,
    allSQL,
    runSQL,
    dataCache
};

export function close() {
    try {
        if (db) db.close();
    } catch (e) {}
    return Promise.resolve();
}