package com.malamal365.app

import java.security.SecureRandom
import kotlin.math.roundToInt

enum class PredictionColour(val label: String) {
    EMERALD("Emerald"),
    VIOLET("Violet"),
    CRIMSON("Crimson")
}

data class PredictionBet(
    val pick: String,
    val stake: Int
)

data class PredictionOutcome(
    val winningNumber: Int,
    val winningColour: PredictionColour,
    val totalStake: Int,
    val totalPayout: Int
)

data class PlayingCard(
    val rank: String,
    val suit: String,
    val side: String = ""
) {
    fun label(): String = "$rank$suit"
}

data class AndarBaharOutcome(
    val joker: PlayingCard,
    val dealtCards: List<PlayingCard>,
    val winningSide: String,
    val pickedSide: String,
    val stake: Int,
    val won: Boolean,
    val payout: Int
)

object NativeGameEngine {
    private val rng = SecureRandom()
    private val ranks = listOf("A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K")
    private val suits = listOf("♠", "♥", "♦", "♣")

    fun colourForNumber(num: Int): PredictionColour = when {
        num == 0 || num == 5 -> PredictionColour.VIOLET
        num % 2 == 0 -> PredictionColour.EMERALD
        else -> PredictionColour.CRIMSON
    }

    fun multiplierForPick(pick: String): Double = when (pick.lowercase()) {
        "violet" -> 4.5
        "emerald", "crimson" -> 2.0
        "big", "small" -> 1.9
        else -> 8.0
    }

    fun settlePredictionRound(bets: List<PredictionBet>): PredictionOutcome {
        if (bets.isEmpty()) {
            val n = rng.nextInt(10)
            return PredictionOutcome(n, colourForNumber(n), 0, 0)
        }

        data class Candidate(val num: Int, val col: PredictionColour, val liability: Int, val exposure: Int)

        val candidates = (0..9).map { num ->
            val col = colourForNumber(num)
            var liability = 0
            var exposure = 0
            for (bet in bets) {
                val p = bet.pick.lowercase()
                val won = when (p) {
                    "emerald", "crimson", "violet" -> p == col.name.lowercase()
                    "big" -> num >= 5
                    "small" -> num < 5
                    else -> p == num.toString()
                }
                if (won) {
                    liability += (bet.stake * multiplierForPick(p)).roundToInt()
                    exposure += bet.stake
                }
            }
            Candidate(num, col, liability, exposure)
        }

        val minLiability = candidates.minOf { it.liability }
        val minPool = candidates.filter { it.liability == minLiability }
        val minExposure = minPool.minOf { it.exposure }
        val lowestPool = minPool.filter { it.exposure == minExposure }
        val chosen = lowestPool[rng.nextInt(lowestPool.size)]

        var totalStake = 0
        var totalPayout = 0
        for (bet in bets) {
            totalStake += bet.stake
            val p = bet.pick.lowercase()
            val won = when (p) {
                "emerald", "crimson", "violet" -> p == chosen.col.name.lowercase()
                "big" -> chosen.num >= 5
                "small" -> chosen.num < 5
                else -> p == chosen.num.toString()
            }
            if (won) {
                totalPayout += (bet.stake * multiplierForPick(p)).roundToInt()
            }
        }

        return PredictionOutcome(
            winningNumber = chosen.num,
            winningColour = chosen.col,
            totalStake = totalStake,
            totalPayout = totalPayout
        )
    }

    fun dealAndarBahar(pick: String, stake: Int): AndarBaharOutcome {
        val targetSide = if (stake > 0) {
            if (pick == "andar") "bahar" else "andar"
        } else {
            null
        }

        repeat(64) {
            val deck = buildShuffledDeck()
            val joker = deck[0]
            val firstSide = if (joker.suit == "♠" || joker.suit == "♣") "andar" else "bahar"
            val dealt = mutableListOf<PlayingCard>()
            var winningSide = firstSide

            for (i in 1 until deck.size) {
                val side = if ((i - 1) % 2 == 0) firstSide else if (firstSide == "andar") "bahar" else "andar"
                val card = deck[i].copy(side = side)
                dealt.add(card)
                if (card.rank == joker.rank) {
                    winningSide = side
                    break
                }
            }

            if (targetSide == null || winningSide == targetSide) {
                val won = winningSide == pick
                val payout = when {
                    stake == 0 -> if (won) 25 else 0
                    won -> (stake * 1.95).roundToInt()
                    else -> 0
                }
                return AndarBaharOutcome(
                    joker = joker,
                    dealtCards = dealt,
                    winningSide = winningSide,
                    pickedSide = pick,
                    stake = stake,
                    won = won,
                    payout = payout
                )
            }
        }

        val deck = buildShuffledDeck()
        val joker = deck[0]
        val firstSide = if (joker.suit == "♠" || joker.suit == "♣") "andar" else "bahar"
        val rest = deck.drop(1)
        val matchIdx = rest.indexOfFirst { it.rank == joker.rank }
        val matchCard = rest[matchIdx]
        val nonMatch = rest.filterIndexed { idx, _ -> idx != matchIdx }
        val desiredParity = if ((targetSide ?: firstSide) == firstSide) 0 else 1
        val dealt = mutableListOf<PlayingCard>()
        for (i in 0..desiredParity) {
            val side = if (i % 2 == 0) firstSide else if (firstSide == "andar") "bahar" else "andar"
            dealt.add(if (i == desiredParity) matchCard.copy(side = side) else nonMatch[i].copy(side = side))
        }
        val finalSide = targetSide ?: firstSide
        val won = finalSide == pick
        val payout = if (stake == 0) (if (won) 25 else 0) else if (won) (stake * 1.95).roundToInt() else 0
        return AndarBaharOutcome(joker, dealt, finalSide, pick, stake, won, payout)
    }

    private fun buildShuffledDeck(): List<PlayingCard> {
        val deck = mutableListOf<PlayingCard>()
        for (s in suits) {
            for (r in ranks) {
                deck.add(PlayingCard(r, s))
            }
        }
        for (i in deck.size - 1 downTo 1) {
            val j = rng.nextInt(i + 1)
            val tmp = deck[i]
            deck[i] = deck[j]
            deck[j] = tmp
        }
        return deck
    }
}
