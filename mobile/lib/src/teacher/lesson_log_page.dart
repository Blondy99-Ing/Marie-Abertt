/* Cahier de texte d'une séance : ce qui a été fait, et le travail à faire. */
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import 'models.dart';
import 'widgets.dart';

class LessonLogPage extends StatefulWidget {
  const LessonLogPage({super.key, required this.state, required this.session});
  final AppState state;
  final Session session;
  @override
  State<LessonLogPage> createState() => _LessonLogPageState();
}

class _LessonLogPageState extends State<LessonLogPage> {
  final content = TextEditingController(), homework = TextEditingController();
  Map<String, dynamic>? data;
  String? error;
  bool sending = false, dirty = false;

  Session get s => widget.session;
  bool get open => data?['open'] == true;

  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    content.dispose();
    homework.dispose();
    super.dispose();
  }

  void show(Map<String, dynamic> got) {
    data = got;
    final log = got['log'] as Map?;
    content.text = log?['content']?.toString() ?? '';
    homework.text = log?['homework']?.toString() ?? '';
    dirty = false;
  }

  Future<void> load() async {
    try {
      final got = await widget.state.lessonLog(s.sessionId);
      error = null;
      show(got);
    } catch (e) {
      error = '$e';
    }
    if (mounted) setState(() {});
  }

  Future<void> save() async {
    setState(() => sending = true);
    String text;
    try {
      show(
        await widget.state.saveLessonLog(
          s.sessionId,
          content.text.trim(),
          homework.text.trim(),
        ),
      );
      text = 'Cahier de texte enregistré.';
    } catch (e) {
      text = 'Non enregistré : $e';
    }
    if (!mounted) return;
    setState(() => sending = false);
    toast(context, text);
  }

  Future<void> leave() async {
    final go = await confirm(
      context,
      'Quitter sans enregistrer ?',
      'Ce que vous avez écrit sera perdu.',
      yes: 'Quitter',
      no: 'Rester',
    );
    if (go && mounted) {
      setState(() => dirty = false);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) Navigator.of(context).pop();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final log = data?['log'] as Map?;
    final previous = data?['previous'] as Map?;
    return PopScope(
      canPop: !dirty,
      onPopInvokedWithResult: (popped, _) {
        if (!popped) leave();
      },
      child: EpPage(
        title: 'Cahier de texte',
        bottom: open
            ? SendButton(
                'Enregistrer',
                icon: Icons.save_outlined,
                busy: sending,
                onPressed: dirty && content.text.trim().isNotEmpty
                    ? save
                    : null,
              )
            : null,
        children: [
          EpCard(
            child: Row(
              children: [
                SubjectTile(subjectIcon(s.modality)),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        s.course,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                          color: Ep.ink,
                        ),
                      ),
                      Text(
                        '${modalityLabel(s.modality)} · ${s.groups}\n${shortDay(s.start)} · ${span(s)}',
                        style: const TextStyle(fontSize: 13, color: Ep.muted),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          if (error != null)
            Notice(
              error!,
              icon: Icons.cloud_off_rounded,
              action: 'Réessayer',
              onAction: load,
            )
          else if (data == null)
            const Padding(
              padding: EdgeInsets.all(40),
              child: Center(child: CircularProgressIndicator()),
            )
          else ...[
            if (previous != null) ...[
              PartTitle(
                'Au cours précédent, le ${shortDay(DateTime.parse(previous['starts_at'].toString()).toLocal()).toLowerCase()}',
              ),
              EpCard(
                child: SizedBox(
                  width: double.infinity,
                  child: _written(previous),
                ),
              ),
              const SizedBox(height: 14),
            ],
            const PartTitle('Ce qui a été fait'),
            if (!open)
              log == null
                  ? Text(
                      s.start.isAfter(widget.state.now())
                          ? 'À remplir une fois le cours commencé.'
                          : 'Aucune page pour ce cours.',
                      style: const TextStyle(color: Ep.muted),
                    )
                  : _written(log)
            else ...[
              TextField(
                controller: content,
                minLines: 4,
                maxLines: 10,
                maxLength: 4000,
                textCapitalization: TextCapitalization.sentences,
                onChanged: (_) => setState(() => dirty = true),
                decoration: const InputDecoration(
                  labelText: 'Notions vues, exercices corrigés…',
                  alignLabelWithHint: true,
                  floatingLabelBehavior: FloatingLabelBehavior.never,
                ),
              ),
              const PartTitle('Travail à faire (facultatif)'),
              TextField(
                controller: homework,
                minLines: 2,
                maxLines: 6,
                maxLength: 2000,
                textCapitalization: TextCapitalization.sentences,
                onChanged: (_) => setState(() => dirty = true),
                decoration: const InputDecoration(
                  labelText: 'Pour le prochain cours',
                  alignLabelWithHint: true,
                  floatingLabelBehavior: FloatingLabelBehavior.never,
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }

  Widget _written(Map log) {
    final work = log['homework']?.toString() ?? '';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          '${log['content']}',
          style: const TextStyle(fontSize: 14.5, height: 1.45, color: Ep.ink),
        ),
        if (work.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text.rich(
            TextSpan(
              text: 'À faire : ',
              style: const TextStyle(fontWeight: FontWeight.w700),
              children: [
                TextSpan(
                  text: work,
                  style: const TextStyle(fontWeight: FontWeight.w400),
                ),
              ],
            ),
            style: const TextStyle(fontSize: 14, height: 1.45, color: Ep.ink),
          ),
        ],
      ],
    );
  }
}
