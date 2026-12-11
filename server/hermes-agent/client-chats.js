"use strict";

/**
 * Customers waiting for AO's reply in Telegram, for the office (AO, 10 Dec
 * 2026): when one writes in, admin goes to its radio console and the office
 * shows who. Read-only: Q_AObot already keeps each Business chat's last
 * in/out times in /opt/hermes/qao_business.json on the VPS, which the
 * read-only "watcher" account (`ssh vps`) can cat. The rules below copy the
 * bot's own "แชทรอตอบ" list (pending_business_replies in qao_webhook.py), so
 * the office and Telegram agree.
 */

const { execFile } = require("node:child_process");
const { EventEmitter } = require("node:events");

const POLL_MS = 30_000;
// A chat left unanswered this long is not "a customer waiting now": admin goes to the radio when a
// message comes in and walks back after an hour (AO 11 Dec 2026: admin stood there all day for a
// 9 h old message). It stays in Q_AObot's own list and hourly Telegram reminders; the office lets it go.
const STALE_SECS = 1 * 3600;
const ADMIN_USER_ID = "8176623971";
const HERMES_BOT_ID = "8654994712";
const TEST_IDS = new Set(["5555555", "7777777", "12345", "67890", "555111222"]);

const CLOSING_WORD =
  /^(ok|okay|okie|oki|โอเค|โอเคร|เค|ได้แล้ว|ได้เลย|ได้ครับ|ได้ค่ะ|ได้คะ|ได้จ้า|ได้|ขอบคุณ|ขอบใจ|thank\w*|thx|ty|you|u|so|much|very|a|lot|na|ka|krub|รับทราบ|ทราบแล้ว|เรียบร้อย|เรียบร้อยแล้ว|เยี่ยม|สุดยอด|น่ารัก|สวย|สวยมาก|ปัง|ดีเลย|ดีมาก|โอเคเลย|จ้า|จ้ะ|ครับ|ค่ะ|คะ|นะ)[\sๆ!~.,ครับค่ะคะนะจ้าาา]*$/i;

/** "ได้ครับ 👍" and the like: the customer is not waiting for anything. */
function isClosingMessage(text) {
  const t = String(text || "").split(/\s+/).filter(Boolean).join(" ");
  if (!t) return false;
  const core = t
    .replace(/[\s\u{1F300}-\u{1FAFF}☀-➿️ๆ!~.,]+/gu, " ")
    .trim();
  if (!core) return true;
  return core.length <= 25 && core.split(/\s+/).every((word) => CLOSING_WORD.test(word));
}

function isCustomer(chatId, info) {
  if (!info || typeof info !== "object" || info.is_bot) return false;
  if (chatId === ADMIN_USER_ID || chatId === HERMES_BOT_ID || TEST_IDS.has(chatId)) return false;
  const name = String(info.name || "").trim();
  const low = name.toLowerCase();
  return !(!name || name === "AO" || low.endsWith("bot") || low.includes("botfather") || low.startsWith("test"));
}

/** The waiting chats in qao_business.json, longest wait first. */
function waitingChats(state, nowSecs) {
  const out = [];
  for (const [chatId, info] of Object.entries(state?.known_chats ?? {})) {
    if (!isCustomer(chatId, info)) continue;
    const tIn = info.last_in_ts;
    if (!tIn) continue;
    if ((info.last_out_ts || 0) >= tIn) continue;
    if ((info.dismissed_ts || 0) >= tIn) continue;
    if (nowSecs - tIn > STALE_SECS) continue;
    if (isClosingMessage(info.last_in_text)) continue;
    const check = info.reply_check || {};
    if (check.ts === tIn && check.needs === false) continue;
    out.push({
      id: chatId,
      name: String(info.name || "ลูกค้า"),
      since: tIn,
      waitingSecs: Math.max(0, nowSecs - tIn),
      lastMessage: String(info.last_in_text || "").slice(0, 80),
    });
  }
  return out.sort((a, b) => b.waitingSecs - a.waitingSecs);
}

const bus = new EventEmitter();
bus.setMaxListeners(0);
let latest = { chats: [], ok: false };
let timer = null;
let listeners = 0;

function poll() {
  execFile(
    "ssh",
    ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "vps", "cat", "/opt/hermes/qao_business.json"],
    { timeout: 25_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
    (err, stdout) => {
      if (err) return; // offline or VPS down: keep what the office shows
      let state;
      try {
        state = JSON.parse(stdout);
      } catch {
        return;
      }
      // Sent on every poll, not only on change: a window whose event
      // listener came up after the first send still gets it within 30 s.
      latest = { chats: waitingChats(state, Math.floor(Date.now() / 1000)), ok: true };
      bus.emit("change", latest);
    },
  );
}

/** Calls onChange with {chats} now (if known) and on every change; returns stop. */
function watchClientChats(onChange) {
  bus.on("change", onChange);
  listeners += 1;
  if (latest.ok) onChange(latest);
  if (!timer) {
    poll();
    timer = setInterval(poll, POLL_MS);
  }
  return () => {
    bus.off("change", onChange);
    listeners -= 1;
    if (listeners <= 0 && timer) {
      clearInterval(timer);
      timer = null;
      listeners = 0;
    }
  };
}

module.exports = { watchClientChats, waitingChats, isClosingMessage };
