/* Séances et feuille d'appel de l'enseignant, et leurs libellés français. */

enum CourseStatus { upcoming, inProgress, completed, cancelled }

/// Fenêtre d'appel appliquée par le serveur : 15 min avant le cours, 2 h après.
enum CallWindow { before, open, after }

class Session {
  const Session({
    required this.id,
    required this.demandId,
    required this.course,
    required this.code,
    required this.modality,
    required this.room,
    required this.groups,
    required this.start,
    required this.end,
    this.cancelled = false,
  });

  factory Session.fromJson(Map<String, dynamic> j) {
    String codes(Object? list) => ((list as List?) ?? const [])
        .map((x) => (x as Map)['code'].toString())
        .join(', ');
    return Session(
      id: j['id'].toString(),
      demandId: j['demand_id']?.toString() ?? j['id'].toString(),
      course: j['course']?.toString() ?? 'Cours',
      code: j['course_code']?.toString() ?? '',
      modality: j['modality']?.toString() ?? '',
      room: codes(j['rooms']),
      groups: codes(j['groups']),
      start: DateTime.parse(j['starts_at'].toString()).toLocal(),
      end: DateTime.parse(j['ends_at'].toString()).toLocal(),
      cancelled: j['status'] == 'cancelled',
    );
  }

  final String id, demandId, course, code, modality, room, groups;
  final DateTime start, end;
  final bool cancelled;

  Duration get duration => end.difference(start);
  String get roomLabel => room.isEmpty ? 'Salle à confirmer' : 'Salle $room';

  CourseStatus statusAt(DateTime now) {
    if (cancelled) return CourseStatus.cancelled;
    if (now.isAfter(end)) return CourseStatus.completed;
    if (!now.isBefore(start)) return CourseStatus.inProgress;
    return CourseStatus.upcoming;
  }

  DateTime get callOpens => start.subtract(const Duration(minutes: 15));
  DateTime get callCloses => end.add(const Duration(hours: 2));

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

String dayLabel(DateTime d) =>
    '${_days[d.weekday - 1]} ${d.day} ${_months[d.month - 1]} ${d.year}';
String shortDay(DateTime d) =>
    '${_days[d.weekday - 1]} ${d.day} ${_months[d.month - 1]}';
String clock(DateTime d) =>
    '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
String span(Session s) => '${clock(s.start)} – ${clock(s.end)}';
bool sameDay(DateTime a, DateTime b) =>
    a.year == b.year && a.month == b.month && a.day == b.day;

String hoursLabel(Duration d) {
  final m = d.inMinutes % 60;
  return m == 0 ? '${d.inHours} h' : '${d.inHours} h ${m.toString().padLeft(2, '0')}';
}

String modalityLabel(String code) => switch (code) {
  'CM' => 'Cours magistral',
  'TD' => 'Travaux dirigés',
  'TP' => 'Travaux pratiques',
  _ => code,
};
