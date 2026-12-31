import 'dart:async';
import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  const ApiException(this.message, {this.status = 0, this.code = 'network'});
  final String message;
  final int status;
  final String code;
  @override
  String toString() => message;

  /// Serveur injoignable ou en panne : la session, elle, reste valable.
  bool get unreachable => status == 0 || status >= 500;
}

class ApiClient {
  ApiClient({http.Client? client, FlutterSecureStorage? storage})
    : _client = client ?? http.Client(),
      _storage = storage ?? const FlutterSecureStorage();
  final http.Client _client;
  final FlutterSecureStorage _storage;
  String? _access;
  String? _refresh;

  /// La session du serveur s'éteint en même temps que le jeton : on renouvelle
  /// donc à mi-vie, sans attendre le refus.
  DateTime? _renewAt;
  Future<bool>? _renewing;

  /// Appelé quand la session est finie pour de bon.
  void Function()? onExpired;

  static Duration? _life(String? token) {
    try {
      final claims =
          jsonDecode(
                utf8.decode(
                  base64Url.decode(base64Url.normalize(token!.split('.')[1])),
                ),
              )
              as Map;
      return Duration(
        seconds:
            (claims['exp'] as num).toInt() - (claims['iat'] as num).toInt(),
      );
    } catch (_) {
      return null; // jeton opaque
    }
  }

  void _received() {
    final life = _life(_access);
    _renewAt = life == null ? null : DateTime.now().add(life ~/ 2);
  }

  String baseUrl = const String.fromEnvironment(
    'EDUPLAN_API_URL',
    defaultValue: 'http://marie-albert.localhost:3200/api/v1',
  );
  // « Se souvenir de moi » : sinon les jetons restent en mémoire et la fermeture déconnecte
  bool _remember = true;
  bool get remember => _remember;

  /// Au-delà, le serveur est jugé injoignable (téléphone hors du réseau).
  static const patience = Duration(seconds: 15);

  Future<bool> restore() async {
    try {
      final url = await _storage.read(key: 'api_url');
      _access = await _storage.read(key: 'access');
      _refresh = await _storage.read(key: 'refresh');
      baseUrl = url ?? baseUrl;
      // âge inconnu : renouvelé dès la première demande
      _renewAt = _life(_access) == null ? null : DateTime(0);
      return _access != null;
    } catch (_) {
      // la clé de chiffrement a été perdue (restauration, réinstallation) :
      // plus rien n'est lisible, on repart de la connexion
      _access = _refresh = null;
      await _storage.deleteAll();
      return false;
    }
  }

  Future<void> login(
    String url,
    String identifier,
    String password, {
    bool remember = true,
  }) async {
    baseUrl = url.trim().replaceFirst(RegExp(r'/+$'), '');
    final data =
        await _request(
              'auth/login',
              'POST',
              body: {'email': identifier.trim(), 'password': password},
              authenticated: false,
            )
            as Map;
    _access = data['access'] as String?;
    _refresh = data['refresh'] as String?;
    if (_access == null || _refresh == null)
      throw const ApiException('Jetons de connexion absents.', code: 'tokens');
    _received();
    _remember = remember;
    // l'une après l'autre : la première écriture crée la clé des suivantes
    await _storage.write(key: 'api_url', value: baseUrl);
    await _storage.write(key: 'access', value: remember ? _access : null);
    await _storage.write(key: 'refresh', value: remember ? _refresh : null);
  }

  Future<void> logout() async {
    _access = _refresh = null;
    _renewAt = null;
    await Future.wait([
      _storage.delete(key: 'access'),
      _storage.delete(key: 'refresh'),
    ]);
  }

  // Brouillons d'appel et dernier planning lu, gardés sur le téléphone.
  Future<String?> readLocal(String key) => _storage.read(key: key);
  Future<void> writeLocal(String key, String? value) => value == null
      ? _storage.delete(key: key)
      : _storage.write(key: key, value: value);

  Future<dynamic> get(String path) => _request(path, 'GET');
  Future<dynamic> post(String path, Object body) =>
      _request(path, 'POST', body: body);
  Future<dynamic> put(String path, Object body) =>
      _request(path, 'PUT', body: body);
  Future<dynamic> delete(String path) => _request(path, 'DELETE');

  Future<dynamic> _request(
    String path,
    String method, {
    Object? body,
    bool authenticated = true,
    bool retry = true,
  }) async {
    if (authenticated &&
        retry &&
        _renewAt != null &&
        DateTime.now().isAfter(_renewAt!)) {
      try {
        await _renew();
      } on ApiException catch (e) {
        if (e.status == 0) rethrow; // hors réseau : inutile d'insister
      }
    }
    final request = http.Request(method, Uri.parse('$baseUrl/$path'));
    request.headers.addAll({
      'Accept': 'application/json',
      if (body != null) 'Content-Type': 'application/json',
    });
    if (authenticated && _access != null)
      request.headers['Authorization'] = 'Bearer $_access';
    if (body != null) request.body = jsonEncode(body);
    http.Response response;
    try {
      response = await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(patience);
    } catch (_) {
      throw const ApiException(
        'Serveur EduPlan inaccessible. Vérifiez l’adresse et le réseau.',
      );
    }
    if (response.statusCode == 401 && authenticated) {
      if (retry && await _renew()) {
        return _request(path, method, body: body, retry: false);
      }
      onExpired?.call();
      throw const ApiException(
        'Votre session a expiré. Reconnectez-vous.',
        status: 401,
        code: 'expired',
      );
    }
    Object? decoded;
    try {
      if (response.bodyBytes.isNotEmpty) {
        decoded = jsonDecode(utf8.decode(response.bodyBytes));
      }
    } on FormatException {
      // une passerelle en panne répond en HTML
      throw ApiException(
        'Le serveur EduPlan ne répond pas correctement.',
        status: response.statusCode >= 300 ? response.statusCode : 502,
      );
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final p = decoded is Map ? decoded : const {};
      throw ApiException(
        p['message']?.toString() ?? 'Erreur du serveur.',
        status: response.statusCode,
        code: p['code']?.toString() ?? 'error',
      );
    }
    return decoded;
  }

  /// Vrai si renouvelée, faux si refusée ; exception si le serveur est injoignable.
  Future<bool> _renew() =>
      _renewing ??= _renewOnce().whenComplete(() => _renewing = null);

  Future<bool> _renewOnce() async {
    if (_refresh == null) return false;
    try {
      final data =
          await _request(
                'auth/refresh',
                'POST',
                body: {'refresh': _refresh},
                authenticated: false,
                retry: false,
              )
              as Map;
      _access = data['access'] as String?;
      _refresh = data['refresh'] as String? ?? _refresh;
      _received();
      if (_remember) {
        await Future.wait([
          _storage.write(key: 'access', value: _access),
          _storage.write(key: 'refresh', value: _refresh),
        ]);
      }
      return _access != null;
    } on ApiException catch (e) {
      if (e.unreachable) rethrow;
      return false;
    }
  }
}
