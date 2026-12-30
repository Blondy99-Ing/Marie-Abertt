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
}

class ApiClient {
  ApiClient({http.Client? client, FlutterSecureStorage? storage})
    : _client = client ?? http.Client(),
      _storage = storage ?? const FlutterSecureStorage();
  final http.Client _client;
  final FlutterSecureStorage _storage;
  String? _access;
  String? _refresh;
  String baseUrl = const String.fromEnvironment(
    'EDUPLAN_API_URL',
    defaultValue: 'http://marie-albert.localhost:3200/api/v1',
  );
  // « Se souvenir de moi » : sinon les jetons restent en mémoire et la fermeture déconnecte
  bool _remember = true;

  Future<bool> restore() async {
    baseUrl = await _storage.read(key: 'api_url') ?? baseUrl;
    _access = await _storage.read(key: 'access');
    _refresh = await _storage.read(key: 'refresh');
    return _access != null;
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
    _remember = remember;
    await Future.wait([
      _storage.write(key: 'api_url', value: baseUrl),
      if (remember) ...[
        _storage.write(key: 'access', value: _access),
        _storage.write(key: 'refresh', value: _refresh),
      ] else ...[
        _storage.delete(key: 'access'),
        _storage.delete(key: 'refresh'),
      ],
    ]);
  }

  Future<void> logout() async {
    _access = _refresh = null;
    await Future.wait([
      _storage.delete(key: 'access'),
      _storage.delete(key: 'refresh'),
    ]);
  }

  // Brouillons d'appel : gardés sur le téléphone, le serveur n'en a pas.
  Future<String?> readLocal(String key) => _storage.read(key: key);
  Future<void> writeLocal(String key, String? value) => value == null
      ? _storage.delete(key: key)
      : _storage.write(key: key, value: value);

  Future<dynamic> get(String path) => _request(path, 'GET');
  Future<dynamic> post(String path, Object body) =>
      _request(path, 'POST', body: body);
  Future<dynamic> put(String path, Object body) =>
      _request(path, 'PUT', body: body);

  Future<dynamic> _request(
    String path,
    String method, {
    Object? body,
    bool authenticated = true,
    bool retry = true,
  }) async {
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
      response = await _client.send(request).then(http.Response.fromStream);
    } catch (_) {
      throw const ApiException(
        'Serveur EduPlan inaccessible. Vérifiez l’adresse et le réseau.',
      );
    }
    if (response.statusCode == 401 && authenticated && retry && await _renew())
      return _request(path, method, body: body, retry: false);
    final decoded = response.body.isEmpty
        ? null
        : jsonDecode(utf8.decode(response.bodyBytes));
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

  Future<bool> _renew() async {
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
      if (_remember) {
        await Future.wait([
          _storage.write(key: 'access', value: _access),
          _storage.write(key: 'refresh', value: _refresh),
        ]);
      }
      return _access != null;
    } catch (_) {
      return false;
    }
  }
}
