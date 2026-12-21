package com.malamal365.app

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.google.android.material.button.MaterialButton
import com.malamal365.app.databinding.ActivityMainBinding

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var wallet: WalletManager
    private val mainHandler = Handler(Looper.getMainLooper())

    private var predSecondsLeft = 40
    private var predStake = 50
    private val activePredBets = mutableListOf<PredictionBet>()
    private val predHistory = mutableListOf<String>()
    private var lastRoundCoinsMsg = "Place your picks before timer reaches 3s!"

    private var abPick = "andar"
    private var abStake = 50
    private var cloudLoadedOnce = false

    private val predictionTicker = object : Runnable {
        override fun run() {
            if (predSecondsLeft > 1) {
                predSecondsLeft -= 1
            } else {
                settleCurrentPredictionRound()
                predSecondsLeft = 40
            }
            renderPredictionTimer()
            mainHandler.postDelayed(this, 1000L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        wallet = WalletManager(this)
        setupNavigation()
        setupLobbyActions()
        setupPredictionControls()
        setupAndarBaharControls()
        setupCloudWebView()
        refreshWalletUi()
        renderPredictionTimer()

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (binding.viewCloud.visibility == View.VISIBLE && binding.webViewArena.canGoBack()) {
                        binding.webViewArena.goBack()
                    } else if (binding.bottomNav.selectedItemId != R.id.nav_lobby) {
                        binding.bottomNav.selectedItemId = R.id.nav_lobby
                    } else {
                        finish()
                    }
                }
            }
        )

        mainHandler.postDelayed(predictionTicker, 1000L)
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(predictionTicker)
        super.onDestroy()
    }

    private fun setupNavigation() {
        binding.bottomNav.setOnItemSelectedListener { item ->
            binding.viewLobby.visibility = if (item.itemId == R.id.nav_lobby) View.VISIBLE else View.GONE
            binding.viewPrediction.visibility = if (item.itemId == R.id.nav_predict) View.VISIBLE else View.GONE
            binding.viewAndarBahar.visibility = if (item.itemId == R.id.nav_andar_bahar) View.VISIBLE else View.GONE
            binding.viewCloud.visibility = if (item.itemId == R.id.nav_cloud) View.VISIBLE else View.GONE

            if (item.itemId == R.id.nav_cloud && !cloudLoadedOnce) {
                cloudLoadedOnce = true
                binding.webViewArena.loadUrl(getString(R.string.arena_url))
            }
            true
        }
    }

    private fun setupLobbyActions() {
        val shareClick = View.OnClickListener {
            if (!ApkShareHelper.shareInstalledApk(this)) {
                Toast.makeText(this, "Unable to share APK file on this device.", Toast.LENGTH_SHORT).show()
            }
        }
        binding.btnTopShareApk.setOnClickListener(shareClick)
        binding.btnLobbyShareApk.setOnClickListener(shareClick)
        binding.btnCloudShareApk.setOnClickListener(shareClick)

        binding.btnDailyBonus.setOnClickListener {
            val (ok, _) = wallet.claimDailyBonus()
            if (ok) {
                refreshWalletUi()
                Toast.makeText(this, "+250 Daily Coins credited!", Toast.LENGTH_SHORT).show()
            } else {
                Toast.makeText(this, "Daily bonus already claimed. Come back after 24h.", Toast.LENGTH_SHORT).show()
            }
        }

        binding.cardOpenPrediction.setOnClickListener {
            binding.bottomNav.selectedItemId = R.id.nav_predict
        }
        binding.cardOpenAndarBahar.setOnClickListener {
            binding.bottomNav.selectedItemId = R.id.nav_andar_bahar
        }
        binding.cardOpenCloud.setOnClickListener {
            binding.bottomNav.selectedItemId = R.id.nav_cloud
        }
    }

    private fun setupPredictionControls() {
        val stakeValues = listOf(25, 50, 100, 250, 500)
        val stakeButtons = mutableListOf<MaterialButton>()

        fun refreshStakeButtons() {
            stakeButtons.forEachIndexed { idx, btn ->
                val selected = stakeValues[idx] == predStake
                btn.setBackgroundColor(
                    ContextCompat.getColor(
                        this,
                        if (selected) R.color.accent_gold else R.color.bg_card
                    )
                )
                btn.setTextColor(
                    ContextCompat.getColor(
                        this,
                        if (selected) R.color.bg_midnight else R.color.text_primary
                    )
                )
            }
        }

        stakeValues.forEach { amt ->
            val btn = MaterialButton(this).apply {
                text = amt.toString()
                textSize = 12f
                insetTop = 0
                insetBottom = 0
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                    marginEnd = 6
                }
                setOnClickListener {
                    predStake = amt
                    refreshStakeButtons()
                }
            }
            stakeButtons.add(btn)
            binding.predStakeRow.addView(btn)
        }
        refreshStakeButtons()

        binding.btnPickEmerald.setOnClickListener { placePredictionBet("emerald") }
        binding.btnPickViolet.setOnClickListener { placePredictionBet("violet") }
        binding.btnPickCrimson.setOnClickListener { placePredictionBet("crimson") }
        binding.btnPickSmall.setOnClickListener { placePredictionBet("small") }
        binding.btnPickBig.setOnClickListener { placePredictionBet("big") }

        for (digit in 0..9) {
            val btn = MaterialButton(this).apply {
                text = digit.toString()
                textSize = 13f
                setBackgroundColor(ContextCompat.getColor(this@MainActivity, R.color.bg_card))
                setTextColor(ContextCompat.getColor(this@MainActivity, R.color.text_primary))
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                    marginEnd = 4
                }
                setOnClickListener { placePredictionBet(digit.toString()) }
            }
            if (digit < 5) binding.predNumRow1.addView(btn) else binding.predNumRow2.addView(btn)
        }
    }

    private fun placePredictionBet(pick: String) {
        if (predSecondsLeft <= 3) {
            Toast.makeText(this, "Round locked! Wait for the next 40s cycle.", Toast.LENGTH_SHORT).show()
            return
        }
        if (activePredBets.size >= 6) {
            Toast.makeText(this, "Maximum 6 picks per round reached.", Toast.LENGTH_SHORT).show()
            return
        }
        if (!wallet.deductCoins(predStake, "40s Prediction (${pick.uppercase()})")) {
            Toast.makeText(this, "Insufficient Virtual Coins.", Toast.LENGTH_SHORT).show()
            return
        }
        activePredBets.add(PredictionBet(pick, predStake))
        refreshWalletUi()
        renderPredictionSlip()
        Toast.makeText(this, "Locked $predStake Coins on ${pick.uppercase()}", Toast.LENGTH_SHORT).show()
    }

    private fun settleCurrentPredictionRound() {
        val outcome = NativeGameEngine.settlePredictionRound(activePredBets)
        if (outcome.totalPayout > 0) {
            wallet.creditCoins(outcome.totalPayout, "40s Prediction Win (${outcome.winningColour.label} #${outcome.winningNumber})")
        }
        lastRoundCoinsMsg = if (outcome.totalStake == 0) {
            "Last Round: ${outcome.winningColour.label} #${outcome.winningNumber}"
        } else if (outcome.totalPayout > 0) {
            "Result ${outcome.winningColour.label} #${outcome.winningNumber} · WON +${outcome.totalPayout} Coins!"
        } else {
            "Result ${outcome.winningColour.label} #${outcome.winningNumber} · Staked ${outcome.totalStake} Coins"
        }

        predHistory.add(0, "${outcome.winningColour.label.first()}#${outcome.winningNumber}")
        if (predHistory.size > 12) predHistory.removeLast()

        activePredBets.clear()
        refreshWalletUi()
        renderPredictionSlip()
        binding.tvPredLastResult.text = lastRoundCoinsMsg
        binding.tvPredHistory.text = "Recent Outcomes: ${predHistory.joinToString("  ·  ")}"
    }

    private fun renderPredictionTimer() {
        val locked = predSecondsLeft <= 3
        binding.tvPredTimer.text = "${predSecondsLeft}s · ${if (locked) "LOCKED" else "OPEN"}"
        binding.tvPredTimer.setTextColor(
            ContextCompat.getColor(this, if (locked) R.color.accent_gold else R.color.accent_sky)
        )
        binding.progressPredTimer.progress = predSecondsLeft
    }

    private fun renderPredictionSlip() {
        if (activePredBets.isEmpty()) {
            binding.tvPredSlip.text = "Current Round Bets: None yet"
        } else {
            val summary = activePredBets.joinToString("\n") { "• ${it.pick.uppercase()} — ${it.stake} Coins" }
            binding.tvPredSlip.text = "Current Round Bets (${activePredBets.size}/6):\n$summary"
        }
    }

    private fun setupAndarBaharControls() {
        fun refreshSideUi() {
            val andarSelected = abPick == "andar"
            binding.btnAbAndar.setBackgroundColor(
                ContextCompat.getColor(this, if (andarSelected) R.color.accent_sky else R.color.bg_card)
            )
            binding.btnAbAndar.setTextColor(
                ContextCompat.getColor(this, if (andarSelected) R.color.bg_midnight else R.color.text_primary)
            )
            binding.btnAbBahar.setBackgroundColor(
                ContextCompat.getColor(this, if (!andarSelected) R.color.accent_crimson else R.color.bg_card)
            )
            binding.btnAbBahar.setTextColor(ContextCompat.getColor(this, R.color.text_primary))
            binding.btnAbDeal.text =
                "Deal Cards (${abPick.uppercase()} · ${if (abStake == 0) "Free" else "$abStake Coins"})"
        }

        binding.btnAbAndar.setOnClickListener {
            abPick = "andar"
            refreshSideUi()
        }
        binding.btnAbBahar.setOnClickListener {
            abPick = "bahar"
            refreshSideUi()
        }

        val abStakes = listOf(0, 25, 50, 100, 250, 500)
        val abButtons = mutableListOf<MaterialButton>()

        fun refreshAbStakes() {
            abButtons.forEachIndexed { idx, btn ->
                val selected = abStakes[idx] == abStake
                btn.setBackgroundColor(
                    ContextCompat.getColor(this, if (selected) R.color.accent_gold else R.color.bg_card)
                )
                btn.setTextColor(
                    ContextCompat.getColor(this, if (selected) R.color.bg_midnight else R.color.text_primary)
                )
            }
            refreshSideUi()
        }

        abStakes.forEach { amt ->
            val btn = MaterialButton(this).apply {
                text = if (amt == 0) "Free" else amt.toString()
                textSize = 11f
                insetTop = 0
                insetBottom = 0
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                    marginEnd = 4
                }
                setOnClickListener {
                    abStake = amt
                    refreshAbStakes()
                }
            }
            abButtons.add(btn)
            binding.abStakeRow.addView(btn)
        }
        refreshAbStakes()

        binding.btnAbDeal.setOnClickListener {
            if (abStake > 0 && !wallet.deductCoins(abStake, "Andar Bahar (${abPick.uppercase()})")) {
                Toast.makeText(this, "Insufficient Virtual Coins or choose Free practice.", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }

            val outcome = NativeGameEngine.dealAndarBahar(abPick, abStake)
            if (outcome.payout > 0) {
                wallet.creditCoins(outcome.payout, "Andar Bahar Win (${outcome.winningSide.uppercase()})")
            }

            val isRedJoker = outcome.joker.suit == "♥" || outcome.joker.suit == "♦"
            binding.tvAbJoker.text = outcome.joker.label()
            binding.tvAbJoker.setTextColor(if (isRedJoker) Color.parseColor("#E11D48") else Color.parseColor("#0F172A"))
            binding.tvAbStatus.text = "Matched ${outcome.joker.rank} on ${outcome.winningSide.uppercase()} (${outcome.dealtCards.size} cards)"

            val andarCards = outcome.dealtCards.filter { it.side == "andar" }.joinToString("  ") { it.label() }
            val baharCards = outcome.dealtCards.filter { it.side == "bahar" }.joinToString("  ") { it.label() }
            binding.tvAbAndarCards.text = if (andarCards.isEmpty()) "—" else andarCards
            binding.tvAbBaharCards.text = if (baharCards.isEmpty()) "—" else baharCards

            binding.tvAbResult.text = if (outcome.won) {
                "WON on ${outcome.winningSide.uppercase()}! +${outcome.payout} Virtual Coins"
            } else {
                "Matched on ${outcome.winningSide.uppercase()} · 0 Coins"
            }
            refreshWalletUi()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupCloudWebView() {
        val settings = binding.webViewArena.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mediaPlaybackRequiresUserGesture = false

        binding.webViewArena.webChromeClient = WebChromeClient()
        binding.webViewArena.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                binding.swipeCloud.isRefreshing = false
                binding.tvCloudStatus.text = "Connected · Online Multiplayer Arena"
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    binding.swipeCloud.isRefreshing = false
                    binding.tvCloudStatus.text = "Offline — Use Lobby, 40s Predict & Andar Bahar locally!"
                }
            }
        }

        binding.swipeCloud.setOnChildScrollUpCallback { _, _ ->
            binding.webViewArena.scrollY > 0
        }
        binding.swipeCloud.setOnRefreshListener {
            binding.webViewArena.reload()
        }
        binding.btnCloudReload.setOnClickListener {
            binding.tvCloudStatus.text = "Connecting..."
            binding.webViewArena.loadUrl(getString(R.string.arena_url))
        }
    }

    private fun refreshWalletUi() {
        val coins = wallet.getCoins()
        binding.tvCoinsBalance.text = "%,d Coins".format(coins)
        val ledger = wallet.getLedger().take(6)
        binding.tvLedgerList.text = if (ledger.isEmpty()) {
            "No activity yet"
        } else {
            ledger.joinToString("\n") {
                val sign = if (it.delta >= 0) "+" else ""
                "${it.title}: $sign${it.delta} (Bal: ${it.balanceAfter})"
            }
        }
    }
}
