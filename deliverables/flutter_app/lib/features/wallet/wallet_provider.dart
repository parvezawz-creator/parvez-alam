import 'package:flutter/foundation.dart';

class WalletController extends ChangeNotifier {
  int mainCoins = 1000;
  int bonusCoins = 250;
  int promoCoins = 100;

  void applyServerCredit(int delta) {
    mainCoins = (mainCoins + delta).clamp(0, 100000000);
    notifyListeners();
  }
}
