/* Disponibilités hebdomadaires de l'enseignant. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'widgets.dart';

class AvailabilityPage extends StatefulWidget {
  const AvailabilityPage({super.key, required this.state});
  final AppState state;
  @override
  State<AvailabilityPage> createState() => _AvailabilityPageState();
}

class _AvailabilityPageState extends State<AvailabilityPage> {
  late Map<String, int> choices;
  late final note = TextEditingController(
    text: widget.state.availability?['note']?.toString() ?? '',
  );

  @override
  void dispose() {
    note.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    choices = _initial();
  }

  Map<String, int> _initial() {
    final data = widget.state.availability ?? const <String, dynamic>{};
    final slots = ((data['slots'] as List?) ?? const []).cast<Map>();
    final available = ((data['available'] as List?) ?? const []).cast<Map>();
    final preferences = ((data['preferences'] as List?) ?? const [])
        .cast<Map>();
    return {
      for (final s in slots)
        s['id'].toString():
            preferences.any(
              (p) => p['weekday'] == s['weekday'] && _covers(p, s),
            )
            ? 2
            : available.any(
                (p) => p['weekday'] == s['weekday'] && _covers(p, s),
              )
            ? 1
            : 0,
    };
  }

  static bool _covers(Map p, Map s) =>
      p['start'].toString().compareTo(s['start'].toString()) <= 0 &&
      p['end'].toString().compareTo(s['end'].toString()) >= 0;
  @override
  Widget build(BuildContext context) {
    final slots = ((widget.state.availability?['slots'] as List?) ?? const [])
        .cast<Map>();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text(
          'Touchez un créneau : indisponible, disponible, puis préféré',
          style: TextStyle(color: Ep.muted),
        ),
        const SizedBox(height: 16),
        if (slots.isEmpty)
          const Notice(
            'Aucun créneau pédagogique n’est configuré.',
            icon: Icons.schedule_rounded,
          ),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: slots.length,
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            childAspectRatio: 1.55,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
          ),
          itemBuilder: (_, i) {
            final s = slots[i];
            final key = s['id'].toString();
            final value = choices[key] ?? 0;
            final colors = [
              const Color(0xFFF1F5F9),
              const Color(0xFFECFDF3),
              const Color(0xFFF5F0FF),
            ];
            return InkWell(
              onTap: () => setState(() => choices[key] = (value + 1) % 3),
              borderRadius: BorderRadius.circular(15),
              child: Ink(
                decoration: BoxDecoration(
                  color: colors[value],
                  borderRadius: BorderRadius.circular(15),
                  border: Border.all(
                    color: [
                      const Color(0xFFCBD5E1),
                      const Color(0xFF86E3AE),
                      const Color(0xFFC4A7FF),
                    ][value],
                  ),
                ),
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      '${const ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'][(s['weekday'] as int) - 1]} · ${AppState.hm(s['start'])}–${AppState.hm(s['end'])}',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        color: Ep.navy,
                      ),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      ['Indisponible', 'Disponible', 'Préféré'][value],
                      style: TextStyle(
                        fontSize: 12,
                        color: [
                          const Color(0xFF64748B),
                          const Color(0xFF087A3F),
                          const Color(0xFF6D28D9),
                        ][value],
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 18),
        TextField(
          controller: note,
          minLines: 2,
          maxLines: 4,
          maxLength: 500,
          textCapitalization: TextCapitalization.sentences,
          decoration: const InputDecoration(
            labelText: 'Précision pour la scolarité (facultatif)',
            hintText: 'Ex. : pas avant 9 h le lundi',
            alignLabelWithHint: true,
          ),
        ),
        const SizedBox(height: 10),
        FilledButton.icon(
          onPressed: widget.state.busy || slots.isEmpty
              ? null
              : () async {
                  try {
                    await widget.state.saveAvailability(
                      choices,
                      note: note.text.trim(),
                    );
                    if (context.mounted)
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('Disponibilités enregistrées.'),
                        ),
                      );
                  } catch (e) {
                    if (context.mounted) toast(context, 'Non enregistré : $e');
                  }
                },
          icon: const Icon(Icons.save_rounded),
          label: const Padding(
            padding: EdgeInsets.symmetric(vertical: 14),
            child: Text('Enregistrer'),
          ),
        ),
      ],
    );
  }
}
