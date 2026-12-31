/* Mes heures : par matière, le volume confié, ce qui est fait, programmé,
   et ce que la scolarité doit encore programmer. Aucune rémunération. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'widgets.dart';
import 'models.dart';

const _coming = Color(0xFF9CC2FB), _rest = Color(0xFFE3EAF7);

String _h(int minutes) => hoursLabel(Duration(minutes: minutes));

class HoursPage extends StatefulWidget {
  const HoursPage({super.key, required this.state});
  final AppState state;
  @override
  State<HoursPage> createState() => _HoursPageState();
}

class _HoursPageState extends State<HoursPage> {
  String? error, period;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      await widget.state.loadHours();
      error = null;
    } catch (e) {
      error = '$e';
    }
    if (mounted) setState(() {});
  }

  /// La période choisie, sinon celle en cours, sinon la plus récente.
  Map<String, dynamic>? get current {
    final all = widget.state.hours ?? const [];
    final today = AppState.date(widget.state.now());
    return all.where((p) => p['id'] == period).firstOrNull ??
        all
            .where(
              (p) =>
                  '${p['from']}'.compareTo(today) <= 0 &&
                  '${p['to']}'.compareTo(today) >= 0,
            )
            .firstOrNull ??
        all.firstOrNull;
  }

  @override
  Widget build(BuildContext context) {
    final all = widget.state.hours;
    final p = current;
    final courses = ((p?['courses'] as List?) ?? const []).cast<Map>();
    int sum(String key) => courses.fold(0, (n, c) => n + (c[key] as int));
    return EpPage(
      title: 'Mes heures',
      onRefresh: load,
      children: [
        // hors réseau, les heures du dernier passage restent lisibles
        if (error != null && all == null)
          Notice(
            error!,
            icon: Icons.cloud_off_rounded,
            action: 'Réessayer',
            onAction: load,
          )
        else if (all == null)
          const Padding(
            padding: EdgeInsets.all(40),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (p == null)
          const Notice(
            'Aucun cours ne vous est encore confié.',
            icon: Icons.hourglass_empty_rounded,
          )
        else ...[
          if (all.length > 1) ...[
            DropdownButtonFormField<String>(
              initialValue: p['id'].toString(),
              isExpanded: true,
              items: [
                for (final x in all)
                  DropdownMenuItem(
                    value: x['id'].toString(),
                    child: Text(
                      '${x['name']}',
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
              ],
              onChanged: (v) => setState(() => period = v),
            ),
            const SizedBox(height: 12),
          ] else
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Text(
                '${p['name']}',
                style: const TextStyle(fontSize: 14.5, color: Ep.muted),
              ),
            ),
          Reveal(
            child: _Summary(
              total: sum('total'),
              done: sum('done'),
              coming: sum('coming'),
              unplanned: sum('unplanned'),
              confirmed: sum('confirmed'),
            ),
          ),
          const SizedBox(height: 14),
          const PartTitle('Par matière'),
          for (final (i, c) in courses.indexed)
            Reveal(order: i + 1, child: _Course(c)),
        ],
      ],
    );
  }
}

/// Une barre : fait, programmé, reste.
class _Bar extends StatelessWidget {
  const _Bar({
    required this.done,
    required this.coming,
    required this.total,
    this.dark = false,
  });
  final int done, coming, total;
  final bool dark;
  @override
  Widget build(BuildContext context) {
    final rest = (total - done - coming).clamp(0, 1 << 31);
    final parts = [
      for (final part in [
        (done, dark ? Ep.gold : Ep.blue),
        (coming, dark ? const Color(0xFF8DB4F7) : _coming),
        (rest, dark ? const Color(0x33FFFFFF) : _rest),
      ])
        if (part.$1 > 0) part,
    ];
    return ExcludeSemantics(
      child: ClipRRect(
        borderRadius: BorderRadius.circular(4),
        child: SizedBox(
          height: 8,
          child: Row(
            children: [
              for (final (i, (minutes, color)) in parts.indexed) ...[
                if (i > 0) const SizedBox(width: 2),
                Expanded(
                  flex: minutes,
                  child: ColoredBox(
                    color: color,
                    child: const SizedBox.expand(),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({
    required this.total,
    required this.done,
    required this.coming,
    required this.unplanned,
    required this.confirmed,
  });
  final int total, done, coming, unplanned, confirmed;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      borderRadius: BorderRadius.circular(22),
      gradient: Ep.heroGradient,
      boxShadow: Ep.blueShadow,
    ),
    child: Padding(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '${_h(done)} faites sur ${_h(total)}',
            style: const TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w700,
              color: Colors.white,
              fontFeatures: Ep.tabular,
            ),
          ),
          const SizedBox(height: 14),
          _Bar(done: done, coming: coming, total: total, dark: true),
          const SizedBox(height: 14),
          Row(
            children: [
              _figure('Faites', done, Ep.gold),
              _figure('Programmées', coming, const Color(0xFF8DB4F7)),
              _figure('À programmer', unplanned, const Color(0x66FFFFFF)),
            ],
          ),
          if (confirmed < done)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(
                confirmed == 0
                    ? 'Aucune n’est encore constatée par l’établissement.'
                    : '${_h(confirmed)} constatées par l’établissement.',
                style: const TextStyle(fontSize: 12.5, color: Ep.onNavy),
              ),
            ),
        ],
      ),
    ),
  );

  Widget _figure(String label, int minutes, Color color) => Expanded(
    child: FittedBox(
      fit: BoxFit.scaleDown,
      alignment: Alignment.centerLeft,
      child: Padding(
        padding: const EdgeInsets.only(right: 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 8,
                  height: 8,
                  decoration: BoxDecoration(
                    color: color,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: const TextStyle(fontSize: 12.5, color: Ep.onNavy),
                ),
              ],
            ),
            const SizedBox(height: 3),
            Text(
              _h(minutes),
              style: const TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w700,
                color: Colors.white,
                fontFeatures: Ep.tabular,
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

class _Course extends StatelessWidget {
  const _Course(this.c);
  final Map c;
  @override
  Widget build(BuildContext context) {
    final done = c['done'] as int, coming = c['coming'] as int;
    final rest = c['unplanned'] as int, lost = c['lost'] as int;
    final total = c['total'] as int;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: EpCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${c['course']}',
              style: const TextStyle(
                fontSize: 16,
                height: 1.3,
                fontWeight: FontWeight.w700,
                color: Ep.ink,
              ),
            ),
            Text(
              '${modalityLabel('${c['modality']}')} · ${c['groups']}',
              style: const TextStyle(fontSize: 13, color: Ep.muted),
            ),
            const SizedBox(height: 10),
            _Bar(done: done, coming: coming, total: total),
            const SizedBox(height: 8),
            Text(
              '${_h(done)} faites sur ${_h(total)}',
              style: const TextStyle(
                fontSize: 13.5,
                fontWeight: FontWeight.w700,
                color: Ep.ink,
                fontFeatures: Ep.tabular,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              [
                if (coming > 0) '${_h(coming)} programmées',
                if (rest > 0) '${_h(rest)} à programmer',
                if (coming == 0 && rest == 0) 'Volume terminé',
              ].join(' · '),
              style: const TextStyle(
                fontSize: 13,
                color: Ep.muted,
                fontFeatures: Ep.tabular,
              ),
            ),
            if (lost > 0 && rest > 0)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Meta(
                  Icons.event_busy_outlined,
                  '${_h(lost)} annulées ou non assurées',
                  color: Ep.error,
                ),
              ),
          ],
        ),
      ),
    );
  }
}
