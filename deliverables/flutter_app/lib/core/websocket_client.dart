import 'dart:convert';
import 'package:web_socket_channel/web_socket_channel.dart';

class ArenaSocketClient {
  WebSocketChannel? _channel;

  void connect(String wsUrl) {
    _channel = WebSocketChannel.connect(Uri.parse(wsUrl));
  }

  void send(String type, Map<String, dynamic> payload) {
    _channel?.sink.add(jsonEncode({'type': type, 'payload': payload}));
  }

  Stream<dynamic>? get stream => _channel?.stream;

  void dispose() {
    _channel?.sink.close();
  }
}
