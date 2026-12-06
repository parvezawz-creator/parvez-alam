import 'package:flutter/material.dart';
import 'core/websocket_client.dart';
import 'features/wallet/wallet_provider.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const Malamal365App());
}

class Malamal365App extends StatelessWidget {
  const Malamal365App({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'MALAMAL 365',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark().copyWith(
        scaffoldBackgroundColor: const Color(0xFF060918),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFF38BDF8),
          secondary: Color(0xFFF59E0B),
          surface: Color(0xFF0D142F),
        ),
      ),
      home: const ArenaLobbyScreen(),
    );
  }
}

class ArenaLobbyScreen extends StatefulWidget {
  const ArenaLobbyScreen({super.key});

  @override
  State<ArenaLobbyScreen> createState() => _ArenaLobbyScreenState();
}

class _ArenaLobbyScreenState extends State<ArenaLobbyScreen> {
  final WalletController _wallet = WalletController();
  final ArenaSocketClient _socket = ArenaSocketClient();

  static const List<Map<String, String>> _games = [
    {'id': 'ludo', 'name': 'Royal Ludo', 'category': 'Board'},
    {'id': 'chess', 'name': 'Grandmaster Chess', 'category': 'Board'},
    {'id': 'carrom', 'name': 'Carrom Striker', 'category': 'Cue'},
    {'id': 'pool', 'name': '8 Ball Pool', 'category': 'Cue'},
    {'id': 'fantasy_cricket', 'name': 'Fantasy Cricket', 'category': 'Cricket'},
    {'id': 'cricket_live', 'name': 'Cricket Live Score', 'category': 'Cricket'},
    {'id': 'colour_game', 'name': 'Colour Arena', 'category': 'Prediction'},
    {'id': 'number_game', 'name': 'Number Pulse', 'category': 'Prediction'},
    {'id': 'football', 'name': 'Penalty Striker', 'category': 'Sports'},
    {'id': 'quiz', 'name': 'Quiz Blitz', 'category': 'Trivia'},
    {'id': 'arcade', 'name': 'Neon Breaker', 'category': 'Arcade'},
    {'id': 'tournaments', 'name': 'Championship Cups', 'category': 'Tournament'},
  ];

  @override
  void initState() {
    super.initState();
    _socket.connect('wss://api.malamal365.app/ws');
  }

  @override
  void dispose() {
    _socket.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF0D142F),
        title: const Text('MALAMAL 365', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 16),
            child: Center(
              child: Text(
                '${_wallet.mainCoins} Coins',
                style: const TextStyle(color: Color(0xFFFBBF24), fontWeight: FontWeight.bold),
              ),
            ),
          ),
        ],
      ),
      body: GridView.builder(
        padding: const EdgeInsets.all(16),
        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: 2,
          mainAxisSpacing: 12,
          crossAxisSpacing: 12,
          childAspectRatio: 1.15,
        ),
        itemCount: _games.length,
        itemBuilder: (context, idx) {
          final game = _games[idx];
          return Card(
            color: const Color(0xFF0D142F),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: BorderSide(color: Colors.white.withValues(alpha: 0.08)),
            ),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(game['category']!, style: const TextStyle(color: Color(0xFF38BDF8), fontSize: 12)),
                  Text(game['name']!, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                  ElevatedButton(
                    onPressed: () => _socket.send('room:matchmake', {'gameId': game['id']}),
                    style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF38BDF8), foregroundColor: Colors.black),
                    child: const Text('Play'),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
