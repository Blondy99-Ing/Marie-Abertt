/* Séances et feuille d'appel de l'enseignant, et leurs libellés français. */

enum CourseStatus { upcoming, inProgress, completed, cancelled }

/// Fenêtre d'appel ; son délai vient des réglages de l'établissement.
enum CallWindow { before, open, after }

class Session {
  const Session({
    required this.id,
    required this.sessionId,
    required this.demandId,
    required this.course,
    required this.code,
    required this.modality,
    required this.room,
    required this.groups,
    required this.start,
    required this.end,
    this.cancelled = false,
    this.missed = false,
    this.opens = const Duration(minutes: 15),
    this.closes = const Duration(hours: 2),
  });

  factory Session.fromJson(Map<String, dynamic> j, {Map? attendance}) {
    String codes(Object? list) => ((list as List?) ?? const [])
        .map((x) => (x as Map)['code'].toString())
        .join(', ');
    return Session(
      id: j['id'].toString(),
      sessionId: j['session_id']?.toString() ?? j['id'].toString(),
      demandId: j['demand_id']?.toString() ?? j['id'].toString(),
      course: j['course']?.toString() ?? 'Cours',
      code: j['course_code']?.toString() ?? '',
      modality: j['modality']?.toString() ?? '',
      room: codes(j['rooms']),
      groups: codes(j['groups']),
      start: DateTime.parse(j['starts_at'].toString()).toLocal(),
      end: DateTime.parse(j['ends_at'].toString()).toLocal(),
      cancelled: j['status'] == 'cancelled',
      missed: j['execution_status'] == 'not_delivered',
      opens: Duration(minutes: (attendance?['opens'] as int?) ?? 15),
      closes: Duration(minutes: (attendance?['closes'] as int?) ?? 120),
    );
  }

  final String id, sessionId, demandId, course, code, modality, room, groups;
  final DateTime start, end;
  final bool cancelled;

  /// Appel ouvert tant de temps avant le début, et après la fin.
  final Duration opens, closes;

  /// Constatée « non assurée » par l'établissement.
  final bool missed;

  Duration get duration => end.difference(start);

  /// Avant le cours, un changement ; annulé ou non assuré, un rattrapage.
  bool changeableAt(DateTime now) => lost || now.isBefore(start);
  bool get lost => cancelled || missed;
  String get roomLabel => room.isEmpty ? 'Salle à confirmer' : 'Salle $room';

  CourseStatus statusAt(DateTime now) {
    if (cancelled) return CourseStatus.cancelled;
    if (now.isAfter(end)) return CourseStatus.completed;
    if (!now.isBefore(start)) return CourseStatus.inProgress;
    return CourseStatus.upcoming;
  }

  /// Cours fait : terminé, ni annulé ni constaté non assuré.
  bool doneAt(DateTime now) => !cancelled && !missed && now.isAfter(end);

  /// Temps de cours déjà écoulé, et sa part de la durée (0 à 1).
  Duration elapsed(DateTime now) => now.isBefore(start)
      ? Duration.zero
      : now.isAfter(end)
      ? duration
      : now.difference(start);
  double progress(DateTime now) =>
      duration.inSeconds <= 0 ? 0 : elapsed(now).inSeconds / duration.inSeconds;

  DateTime get callOpens => start.subtract(opens);
  DateTime get callCloses => end.add(closes);

  CallWindow windowAt(DateTime now) => now.isBefore(callOpens)
      ? CallWindow.before
      : now.isAfter(callCloses)
      ? CallWindow.after
      : CallWindow.open;
}

enum Mark { present, absent, unmarked }

Mark markOf(Object? v) => switch (v) {
  'present' => Mark.present,
  'absent' => Mark.absent,
  _ => Mark.unmarked,
};

class Student {
  Student({
    required this.id,
    required this.number,
    required this.firstName,
    required this.lastName,
    required this.group,
    this.mark = Mark.unmarked,
    this.note = '',
  });

  factory Student.fromJson(Map<String, dynamic> j) => Student(
    id: j['id'].toString(),
    number: j['registration_number']?.toString() ?? '',
    firstName: j['first_name']?.toString() ?? '',
    lastName: j['last_name']?.toString() ?? '',
    group: j['group']?.toString() ?? '',
    mark: markOf(j['status']),
    note: j['note']?.toString() ?? '',
  );

  final String id, number, firstName, lastName, group, note;
  Mark mark;

  String get name => '$lastName $firstName'.trim();
  String get initials => initialsOf('$lastName $firstName');
  bool matches(String query) {
    final q = query.trim().toLowerCase();
    return q.isEmpty ||
        name.toLowerCase().contains(q) ||
        number.toLowerCase().contains(q);
  }
}

/// Résumé d'une feuille d'appel, pour les indicateurs du jour.
class Roll {
  Roll.fromJson(Map<String, dynamic> j)
    : ids = {
        for (final x in j['students'] as List) (x as Map)['id'].toString(),
      },
      present = (j['students'] as List)
          .where((x) => (x as Map)['status'] == 'present')
          .length,
      closed = j['closed'] == true;

  final Set<String> ids;
  final int present;
  final bool closed;
  int get total => ids.length;
}

class Totals {
  Totals(Iterable<Student> students)
    : total = students.length,
      present = students.where((s) => s.mark == Mark.present).length,
      absent = students.where((s) => s.mark == Mark.absent).length;

  final int total, present, absent;
  int get unmarked => total - present - absent;
  String get rate => total == 0
      ? '—'
      : '${(present / total * 100).toStringAsFixed(1).replaceAll('.', ',')} %';
}

String initialsOf(String name) {
  final parts = name.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
  return parts.take(2).map((p) => p[0].toUpperCase()).join();
}

const _days = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'];
const _months = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

const _fullDays = [
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
  'Dimanche',
];
const _fullMonths = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

String fullDay(DateTime d) =>
    '${_fullDays[d.weekday - 1]} ${d.day} ${_fullMonths[d.month - 1]}';
String fullMonth(DateTime d) => _fullMonths[d.month - 1];
String dayLabel(DateTime d) =>
    '${_days[d.weekday - 1]} ${d.day} ${_months[d.month - 1]} ${d.year}';
String shortDay(DateTime d) =>
    '${_days[d.weekday - 1]} ${d.day} ${_months[d.month - 1]}';
String clock(DateTime d) =>
    '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
String moment(DateTime d) => '${shortDay(d)} à ${clock(d)}';
String span(Session s) => '${clock(s.start)} – ${clock(s.end)}';
bool sameDay(DateTime a, DateTime b) =>
    a.year == b.year && a.month == b.month && a.day == b.day;

String hoursLabel(Duration d) {
  final m = d.inMinutes % 60;
  return m == 0
      ? '${d.inHours} h'
      : '${d.inHours} h ${m.toString().padLeft(2, '0')}';
}

/// « 25 min » ou « 1 h 20 ». Un temps restant s'arrondit à la minute
/// supérieure, un temps écoulé ([up] faux) à la minute inférieure.
String countdown(Duration d, {bool up = true}) {
  final m = up ? (d.inSeconds / 60).ceil() : d.inMinutes;
  return m < 60 ? '$m min' : hoursLabel(Duration(minutes: m));
}

/// Prochain cours à commencer, dans un planning trié.
Session? upcoming(List<Session> sorted, DateTime now) =>
    sorted.where((s) => !s.cancelled && s.start.isAfter(now)).firstOrNull;

/// Fin du dernier cours, qui n'est pas forcément celui commencé en dernier.
DateTime dayEnd(List<Session> list) =>
    list.map((s) => s.end).reduce((a, b) => a.isAfter(b) ? a : b);

String modalityLabel(String code) => switch (code) {
  'CM' => 'Cours magistral',
  'TD' => 'Travaux dirigés',
  'TP' => 'Travaux pratiques',
  _ => code,
};
