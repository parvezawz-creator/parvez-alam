package com.malamal365.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeGameEngineTest {

    @Test
    fun highestBetLosesInPredictionSettlement() {
        val outcome = NativeGameEngine.settlePredictionRound(
            listOf(
                PredictionBet("emerald", 500),
                PredictionBet("crimson", 100),
                PredictionBet("violet", 100)
            )
        )
        assertEquals(PredictionColour.CRIMSON, outcome.winningColour)
        assertEquals(200, outcome.totalPayout)
    }

    @Test
    fun paidAndarBaharSettlesOppositeHighBetWithMatchingJokerRank() {
        val outcome = NativeGameEngine.dealAndarBahar("andar", 250)
        assertEquals("bahar", outcome.winningSide)
        assertFalse(outcome.won)
        assertEquals(0, outcome.payout)
        assertTrue(outcome.dealtCards.isNotEmpty())
        val lastCard = outcome.dealtCards.last()
        assertEquals(outcome.joker.rank, lastCard.rank)
        assertEquals("bahar", lastCard.side)
    }
}
