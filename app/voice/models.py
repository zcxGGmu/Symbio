"""Use the panel engine without creating a persistent chat or importing scene records."""
import json
import re

import engine
from ai_providers import panel

INSTRUCTIONS = ('你是共生，正在用普通话交谈。用一至三句简短口语回答，不超过一百五十字。'
                '只依据用户明确发来的文字，历史对话仅供参考。没有联网工具，也不能执行操作。'
                '涉及实时信息、没有根据的内容要明确说无法核实。不要声称已执行或已保存。')


def catalog():
    return dict(groups=panel.view({}, [], catalog=True)['groups'])


def bounded(value, limit):
    if (not isinstance(value, str) or not value.strip() or len(value) > limit
            or re.search(r'[\ud800-\udfff\x00]', value)):
        raise ValueError('请重新核对这轮对话。')
    return value.strip()


def compose(data):
    if type(data['practice']) is not bool or data['backend'] not in ('dsh', 'codex'):
        raise ValueError('请选择可用的模型。')
    history = data.get('history', [])
    if not isinstance(history, list) or len(history) > 2:
        raise ValueError('仅可带入本轮已确认的两次问答。')
    turns = [dict(提问=bounded(turn['question'], 280), 回答=bounded(turn['reply'], 205)) for turn in history]
    question = bounded(data['question'], 280)
    prompt = ('此前已确认的问答\n'+json.dumps(turns, ensure_ascii=False)+'\n\n本次问题\n' if turns else '')+question
    context = dict(op='aiPanel', scene='voice', practice=data['practice'], instructions=INSTRUCTIONS,
                   backend=data['backend'], model=bounded(data['model'], 180), effort=bounded(data['effort'], 32))
    if context['backend'] == 'dsh' and 'revision' in data:
        context['revision'] = data['revision']
    return prompt, context


def answer(data, cancel, progress):
    prompt, context = compose(data)
    if data['op'] == 'voicePreview':
        return dict(prompt=prompt, **engine.preview(prompt, context))
    trace = {}
    if cancel.is_set():
        raise ValueError('已取消。')
    result = engine.generate(prompt, context=context, ticket=data.get('ticket'), trace=trace,
                             native=cancel, progress=progress)
    if cancel.is_set():
        raise ValueError('已取消。')
    return dict(text=bounded(result, 60000), runtime=trace)
