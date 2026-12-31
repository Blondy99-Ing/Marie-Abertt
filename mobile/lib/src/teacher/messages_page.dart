/* Messagerie : les conversations, l'annuaire, et le fil d'un échange. */
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../app_state.dart';
import '../theme.dart';
import 'models.dart';
import 'widgets.dart';

class Conversation {
  Conversation.fromJson(Map<String, dynamic> j)
    : id = j['id'].toString(),
      group = j['kind'] == 'group',
      title = j['title']?.toString() ?? '',
      role = j['role']?.toString() ?? '',
      last = j['last']?.toString() ?? '',
      lastBy = j['last_mine'] == true
          ? 'Vous'
          : j['kind'] == 'group'
          ? j['last_by']?.toString() ?? ''
          : '',
      at = DateTime.parse(j['at'].toString()).toLocal(),
      unread = j['unread'] as int? ?? 0,
      members = {
        for (final m in (j['members'] as List?) ?? const [])
          (m as Map)['id'].toString(),
      };

  final String id, title, role, last, lastBy;
  final bool group;
  final DateTime at;
  final int unread;
  final Set<String> members;
}

class _Avatar extends StatelessWidget {
  const _Avatar(this.name, {this.group = false});
  final String name;
  final bool group;
  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: CircleAvatar(
      radius: 22,
      backgroundColor: Ep.lightBlue,
      child: group
          ? const Icon(Icons.groups_outlined, color: Ep.royal)
          : Text(
              // la civilité n'est pas une initiale
              initialsOf(
                name.split(' ').where((w) => !w.endsWith('.')).join(' '),
              ),
              style: const TextStyle(
                fontWeight: FontWeight.w800,
                color: Ep.royal,
              ),
            ),
    ),
  );
}

class MessagesPage extends StatefulWidget {
  const MessagesPage({super.key, required this.state});
  final AppState state;
  @override
  State<MessagesPage> createState() => _MessagesPageState();
}

class _MessagesPageState extends State<MessagesPage> {
  bool loading = true;
  String? error;
  Timer? tick;

  @override
  void initState() {
    super.initState();
    load();
    tick = Timer.periodic(const Duration(seconds: 8), (_) {
      // pas la peine derrière un fil ouvert
      if (ModalRoute.of(context)?.isCurrent ?? true) load();
    });
  }

  @override
  void dispose() {
    tick?.cancel();
    super.dispose();
  }

  Future<void> load() async {
    try {
      await widget.state.loadConversations();
      error = null;
    } catch (e) {
      error = '$e';
    }
    if (mounted) setState(() => loading = false);
  }

  Future<void> open(Widget page) async {
    await Navigator.of(context).push(epRoute<void>(page));
    if (mounted) load();
  }

  Future<void> write() async {
    final who = await Navigator.of(
      context,
    ).push(epRoute<Map<String, dynamic>>(ContactsPage(state: widget.state)));
    if (who == null || !mounted) return;
    // un échange existe déjà avec cette personne : on le reprend
    final known = widget.state.conversations
        .where((c) => !c.group && c.members.contains(who['id'].toString()))
        .firstOrNull;
    await open(
      ThreadPage(
        state: widget.state,
        id: known?.id,
        contact: who['id'].toString(),
        title: '${who['name']}',
        role: '${who['role']}',
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final list = widget.state.conversations;
    final now = widget.state.now();
    return EpPage(
      title: 'Messages',
      onRefresh: load,
      bottom: FilledButton.icon(
        onPressed: write,
        icon: const Icon(Icons.edit_outlined),
        label: const Text('Nouveau message'),
      ),
      children: [
        if (error != null)
          list.isEmpty
              ? Notice(
                  error!,
                  icon: Icons.cloud_off_rounded,
                  action: 'Réessayer',
                  onAction: load,
                )
              : Hint(Icons.cloud_off_rounded, 'Liste non actualisée : $error')
        else if (loading && list.isEmpty)
          const Padding(
            padding: EdgeInsets.all(40),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (list.isEmpty)
          const Notice(
            'Aucune conversation. Écrivez à la scolarité ou à un collègue.',
            icon: Icons.forum_outlined,
          ),
        for (final c in list)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: EpCard(
              border: c.unread > 0 ? const Color(0xFF8DB4F7) : Ep.border,
              onTap: () => open(
                ThreadPage(
                  state: widget.state,
                  id: c.id,
                  title: c.title,
                  role: c.role,
                  group: c.group,
                ),
              ),
              child: Row(
                children: [
                  _Avatar(c.title, group: c.group),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          c.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: Ep.ink,
                          ),
                        ),
                        Text(
                          '${c.lastBy.isEmpty ? '' : '${c.lastBy} : '}${c.last.replaceAll('\n', ' ')}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: c.unread > 0
                                ? FontWeight.w700
                                : FontWeight.w400,
                            color: c.unread > 0 ? Ep.ink : Ep.muted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        ago(c.at, now),
                        style: const TextStyle(fontSize: 12, color: Ep.muted),
                      ),
                      const SizedBox(height: 4),
                      if (c.unread > 0)
                        Badge(
                          label: Text('${c.unread}'),
                          backgroundColor: Ep.blue,
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// Annuaire. Se ferme avec la personne choisie.
class ContactsPage extends StatefulWidget {
  const ContactsPage({super.key, required this.state});
  final AppState state;
  @override
  State<ContactsPage> createState() => _ContactsPageState();
}

class _ContactsPageState extends State<ContactsPage> {
  List<Map<String, dynamic>>? people;
  String? error;
  String query = '';

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      people = await widget.state.contacts();
      error = null;
    } catch (e) {
      error = '$e';
    }
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final q = query.trim().toLowerCase();
    final shown = [
      for (final p in people ?? const <Map<String, dynamic>>[])
        if ('${p['name']} ${p['role']}'.toLowerCase().contains(q)) p,
    ];
    return EpPage(
      title: 'À qui écrire ?',
      children: [
        if (error != null)
          Notice(
            error!,
            icon: Icons.cloud_off_rounded,
            action: 'Réessayer',
            onAction: load,
          )
        else if (people == null)
          const Padding(
            padding: EdgeInsets.all(40),
            child: Center(child: CircularProgressIndicator()),
          )
        else ...[
          TextField(
            onChanged: (v) => setState(() => query = v),
            decoration: const InputDecoration(
              hintText: 'Nom ou fonction',
              prefixIcon: Icon(Icons.search_rounded, color: Ep.navy),
            ),
          ),
          const SizedBox(height: 12),
          if (shown.isEmpty)
            const Notice(
              'Personne ne correspond.',
              icon: Icons.search_off_rounded,
            ),
          for (final p in shown)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: EpCard(
                onTap: () => Navigator.of(context).pop(p),
                padding: const EdgeInsets.all(12),
                child: Row(
                  children: [
                    _Avatar('${p['name']}'),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${p['name']}',
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                              color: Ep.ink,
                            ),
                          ),
                          Text(
                            '${p['role']}',
                            style: const TextStyle(
                              fontSize: 13,
                              color: Ep.muted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ],
    );
  }
}

class ThreadPage extends StatefulWidget {
  const ThreadPage({
    super.key,
    required this.state,
    required this.title,
    required this.role,
    this.id,
    this.contact,
    this.group = false,
  });
  final AppState state;
  final String title, role;

  /// Conversation existante ; sinon elle naît du premier message à [contact].
  final String? id, contact;
  final bool group;
  @override
  State<ThreadPage> createState() => _ThreadPageState();
}

class _ThreadPageState extends State<ThreadPage> {
  static const every = Duration(seconds: 4);
  final input = TextEditingController();
  final _byId = <String, Map<String, dynamic>>{};
  late String? id = widget.id;
  DateTime? seenAt;
  bool more = false, sending = false, polling = false;
  late bool loading = widget.id != null;
  String? error, _read;
  Timer? tick;

  @override
  void initState() {
    super.initState();
    poll();
    tick = Timer.periodic(every, (_) => poll());
  }

  @override
  void dispose() {
    tick?.cancel();
    input.dispose();
    super.dispose();
  }

  static DateTime at(Map m) => DateTime.parse(m['at'].toString()).toLocal();

  /// Du plus récent au plus ancien : la liste est ancrée en bas.
  List<Map<String, dynamic>> get messages =>
      _byId.values.toList()..sort((a, b) => at(b).compareTo(at(a)));

  void _take(Map<String, dynamic> got) {
    for (final m in got['messages'] as List) {
      _byId[(m as Map)['id'].toString()] = m.cast<String, dynamic>();
    }
    seenAt = DateTime.tryParse('${got['seen_at']}')?.toLocal();
  }

  Future<void> poll() async {
    if (id == null || polling) return;
    polling = true;
    try {
      final last = messages.firstOrNull?['id']?.toString();
      final got = await widget.state.thread(id!, after: last);
      _take(got);
      if (last == null) more = got['more'] == true;
      error = null;
      final newest = messages.firstOrNull;
      if (newest != null && newest['mine'] != true && newest['id'] != _read) {
        _read = newest['id'].toString();
        await widget.state.readUntil(id!, _read!);
      }
    } catch (e) {
      error = '$e';
    }
    polling = false;
    if (mounted) setState(() => loading = false);
  }

  Future<void> older() async {
    try {
      final got = await widget.state.thread(
        id!,
        before: messages.last['id'].toString(),
      );
      _take(got);
      more = got['more'] == true;
    } catch (e) {
      if (mounted) toast(context, '$e');
    }
    if (mounted) setState(() {});
  }

  Future<void> send() async {
    final text = input.text.trim();
    if (text.isEmpty || sending) return;
    setState(() => sending = true);
    try {
      if (id == null) {
        id = (await widget.state.startConversation(widget.contact!, text)).id;
        await poll();
      } else {
        final m = await widget.state.sendMessage(id!, text);
        _byId[m['id'].toString()] = m;
      }
      input.clear();
    } catch (e) {
      // le texte reste dans le champ
      if (mounted) toast(context, 'Message non envoyé : $e');
    }
    if (mounted) setState(() => sending = false);
  }

  @override
  Widget build(BuildContext context) {
    final list = messages;
    return Scaffold(
      appBar: AppBar(
        title: Column(
          children: [
            Text(widget.title, overflow: TextOverflow.ellipsis),
            if (widget.role.isNotEmpty)
              Text(
                widget.role,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w400,
                  color: Ep.muted,
                ),
              ),
          ],
        ),
      ),
      body: SafeArea(
        top: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: Column(
              children: [
                if (error != null)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
                    child: Hint(
                      Icons.cloud_off_rounded,
                      'Conversation non actualisée : $error',
                    ),
                  ),
                Expanded(
                  child: loading
                      ? const Center(child: CircularProgressIndicator())
                      : list.isEmpty
                      ? Notice(
                          'Écrivez votre premier message à ${widget.title}.',
                          icon: Icons.forum_outlined,
                        )
                      : ListView.builder(
                          reverse: true,
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                          itemCount: list.length + (more ? 1 : 0),
                          itemBuilder: (_, i) => i == list.length
                              ? Center(
                                  child: TextButton(
                                    onPressed: older,
                                    child: const Text(
                                      'Voir les messages précédents',
                                    ),
                                  ),
                                )
                              : _bubble(list, i),
                        ),
                ),
                _composer(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _bubble(List<Map<String, dynamic>> list, int i) {
    final m = list[i], mine = list[i]['mine'] == true;
    final when = at(m), now = widget.state.now();
    final newDay =
        i == list.length - 1 ||
        !sameDay(when, at(list[i + 1])); // suivant = plus ancien
    final seen = mine && i == 0 && seenAt != null && !seenAt!.isBefore(when);
    return Column(
      children: [
        if (newDay)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Text(
              sameDay(when, now) ? 'Aujourd’hui' : fullDay(when),
              style: const TextStyle(fontSize: 12.5, color: Ep.muted),
            ),
          ),
        Align(
          alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: MediaQuery.sizeOf(context).width.clamp(0, 760) * .78,
            ),
            child: Container(
              margin: const EdgeInsets.only(bottom: 6),
              padding: const EdgeInsets.fromLTRB(13, 9, 13, 7),
              decoration: BoxDecoration(
                color: mine ? Ep.blue : Colors.white,
                border: mine ? null : Border.all(color: Ep.border),
                borderRadius: BorderRadius.only(
                  topLeft: const Radius.circular(16),
                  topRight: const Radius.circular(16),
                  bottomLeft: Radius.circular(mine ? 16 : 4),
                  bottomRight: Radius.circular(mine ? 4 : 16),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (widget.group && !mine)
                    Text(
                      '${m['by']}',
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: Ep.royal,
                      ),
                    ),
                  Text(
                    '${m['body']}',
                    style: TextStyle(
                      fontSize: 15,
                      height: 1.35,
                      color: mine ? Colors.white : Ep.ink,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '${clock(when)}${seen ? ' · Lu' : ''}',
                    style: TextStyle(
                      fontSize: 11.5,
                      color: mine ? const Color(0xFFDCE8FF) : Ep.muted,
                      fontFeatures: Ep.tabular,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _composer() => DecoratedBox(
    decoration: const BoxDecoration(
      color: Colors.white,
      border: Border(top: BorderSide(color: Ep.border)),
    ),
    child: Padding(
      padding: const EdgeInsets.fromLTRB(12, 8, 8, 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Expanded(
            child: TextField(
              controller: input,
              minLines: 1,
              maxLines: 5,
              textCapitalization: TextCapitalization.sentences,
              inputFormatters: [LengthLimitingTextInputFormatter(4000)],
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                hintText: widget.group
                    ? 'Écrire à tout le groupe'
                    : 'Votre message',
              ),
            ),
          ),
          const SizedBox(width: 4),
          IconButton(
            tooltip: 'Envoyer',
            constraints: const BoxConstraints.tightFor(width: 48, height: 48),
            // toujours active : un appui aussitôt après la frappe n'est pas perdu
            onPressed: send,
            icon: sending
                ? const SizedBox.square(
                    dimension: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.send_rounded),
            color: input.text.trim().isEmpty
                ? const Color(0xFF8A9BC0)
                : Ep.blue,
          ),
        ],
      ),
    ),
  );
}
