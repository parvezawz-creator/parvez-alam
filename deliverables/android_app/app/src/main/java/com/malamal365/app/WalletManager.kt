package com.malamal365.app

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

data class CoinLedgerEntry(
    val title: String,
    val delta: Int,
    val balanceAfter: Int,
    val timestampMs: Long
)

class WalletManager(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("malamal365_wallet", Context.MODE_PRIVATE)

    init {
        if (!prefs.contains(KEY_COINS)) {
            prefs.edit()
                .putInt(KEY_COINS, INITIAL_WELCOME_COINS)
                .putLong(KEY_LAST_DAILY_MS, 0L)
                .apply()
            appendLedger("Welcome Entertainment Bonus", INITIAL_WELCOME_COINS, INITIAL_WELCOME_COINS)
        }
    }

    fun getCoins(): Int = prefs.getInt(KEY_COINS, INITIAL_WELCOME_COINS)

    fun deductCoins(amount: Int, note: String): Boolean {
        if (amount <= 0) return true
        val current = getCoins()
        if (current < amount) return false
        val next = current - amount
        prefs.edit().putInt(KEY_COINS, next).apply()
        appendLedger(note, -amount, next)
        return true
    }

    fun creditCoins(amount: Int, note: String): Int {
        val current = getCoins()
        if (amount <= 0) return current
        val next = current + amount
        prefs.edit().putInt(KEY_COINS, next).apply()
        appendLedger(note, amount, next)
        return next
    }

    fun canClaimDailyBonus(nowMs: Long = System.currentTimeMillis()): Boolean {
        val last = prefs.getLong(KEY_LAST_DAILY_MS, 0L)
        return nowMs - last >= DAILY_COOLDOWN_MS
    }

    fun claimDailyBonus(nowMs: Long = System.currentTimeMillis()): Pair<Boolean, Int> {
        if (!canClaimDailyBonus(nowMs)) {
            return false to getCoins()
        }
        val next = getCoins() + DAILY_BONUS_COINS
        prefs.edit()
            .putInt(KEY_COINS, next)
            .putLong(KEY_LAST_DAILY_MS, nowMs)
            .apply()
        appendLedger("Daily Login Bonus", DAILY_BONUS_COINS, next)
        return true to next
    }

    fun getLedger(): List<CoinLedgerEntry> {
        val raw = prefs.getString(KEY_LEDGER, "[]") ?: "[]"
        val out = mutableListOf<CoinLedgerEntry>()
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                out.add(
                    CoinLedgerEntry(
                        title = obj.optString("title", "Entry"),
                        delta = obj.optInt("delta", 0),
                        balanceAfter = obj.optInt("balanceAfter", 0),
                        timestampMs = obj.optLong("ts", 0L)
                    )
                )
            }
        } catch (_: Exception) {
        }
        return out
    }

    private fun appendLedger(title: String, delta: Int, balanceAfter: Int) {
        val arr = try {
            JSONArray(prefs.getString(KEY_LEDGER, "[]") ?: "[]")
        } catch (_: Exception) {
            JSONArray()
        }
        val next = JSONArray()
        next.put(
            JSONObject().apply {
                put("title", title)
                put("delta", delta)
                put("balanceAfter", balanceAfter)
                put("ts", System.currentTimeMillis())
            }
        )
        val maxKeep = 20
        for (i in 0 until minOf(arr.length(), maxKeep - 1)) {
            next.put(arr.get(i))
        }
        prefs.edit().putString(KEY_LEDGER, next.toString()).apply()
    }

    companion object {
        private const val KEY_COINS = "coins_balance"
        private const val KEY_LAST_DAILY_MS = "last_daily_ms"
        private const val KEY_LEDGER = "ledger_json"
        private const val INITIAL_WELCOME_COINS = 1000
        private const val DAILY_BONUS_COINS = 250
        private const val DAILY_COOLDOWN_MS = 24L * 60L * 60L * 1000L
    }
}
