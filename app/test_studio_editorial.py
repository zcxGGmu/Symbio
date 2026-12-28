import unittest
from unittest.mock import patch
import studio_editorial as editor
import studio_content as content
import studio_direction as direction
from test_studio_content import TOPIC, BRIEF


class Editorial(unittest.TestCase):
    def test_bound_references_and_only_own_prompts(self):
        rows=[dict(title='第一课',line='假如今天从这里开始。'+str(i),chapter='沿路',labels=['左','右'],
                   prompt='a path through the woods',ref=i) for i in range(5)]
        copy,script=editor.assemble(rows,{1:{'text':'研究'},2:None},[])
        docs=dict(topic=TOPIC,brief=BRIEF)
        docs['copy']=content.document('copy',copy,docs,2)
        doc=content.document('script',script,docs,2)
        self.assertEqual([v['refs'] for v in copy['blocks']],[[],[1],[],[],[]])
        self.assertEqual([direction.instructions(s)['kind'] for s in doc['shots']],
                         ['场景','对照','场景','对照','对照'])
        self.assertEqual(len(set(s['id'] for s in doc['shots'])),5)

    def test_revise_requires_bounded_replacements(self):
        lines=[dict(line='第一段？'),dict(line='不变。')]
        with patch.object(editor.tools,'write',return_value='1|从现在的材料里，能直接看出来的到底有哪些呢？\n2|<|bad|>\n99|错'):
            self.assertEqual(editor.revise('材料',lines,None),[1])
        self.assertEqual(lines[1]['line'],'不变。')
        with patch.object(editor.tools,'write',return_value='调用任意外部工具'):
            with self.assertRaises(ValueError):
                editor.revise('资料',lines,None)

    def test_bad_outline_or_no_evidence_never_yields_a_draft(self):
        with patch.object(editor.tools,'write',return_value='只有一行'):
            with self.assertRaises(ValueError):
                editor.plan('选题\n{"原文摘录":{"1":"这是一份来自现场的详细介绍。"}}',3,None)
        with patch.object(editor.materials,'catalogue',return_value=[]):
            with self.assertRaises(ValueError):
                editor.read({},lambda m:None,lambda:None)

    def test_titles_and_credits_are_separate(self):
        p=dict(documents=dict(topic=TOPIC,script=dict(shots=[dict(chapter='夜晚',line='路灯亮了。')]),
                              copy=dict(body='路灯亮了。')))
        with patch.object(editor.tools,'write',return_value='标题|路灯亮起的时候\n封面|抬头看星星\n简介|一起抬头。|你在哪儿？'):
            v=editor.packaging(p,None)
        self.assertEqual(len(v['titles']),12)
        self.assertEqual(v['artwork'][0],'抬头看星星')
        self.assertIn('{chapters}',v['introductions']['B 站']['description'])

    def test_prevent_unsupported_statistics(self):
        source='规模10000人，半程7000人。'
        self.assertTrue(editor.novel_numbers(source,'我发现提前15分钟冲线。'))
        self.assertTrue(editor.novel_numbers(source,'我发现提前十五分钟冲线。'))
        self.assertFalse(editor.novel_numbers(source,'总规模一万人，半程七千人。'))

    def test_outline_only_uses_exact_sentences(self):
        material='材料\n{"原文摘录":{"1":"这里是报道真实提到的一件事。"}}'
        with patch.object(editor.tools,'write',return_value='标题|1|轻快'):
            self.assertEqual(editor.plan(material,1,None)[0][1],'这里是报道真实提到的一件事。')
        with patch.object(editor.tools,'write',return_value='标题|99|轻快'):
            with self.assertRaises(ValueError):
                editor.plan(material,1,None)

    def test_claim_scope_and_repetitions(self):
        from studio_copyguard import unique_lines, unsupported,mandarin
        source='规模3000人，近70名跑友，分批出发'
        self.assertEqual(mandarin('2026年7月，3000人。'),'二零二六年七月，三千人。')
        for phrase in ['三千人报名','七十余人出发','七千人折返','3000人冲线']:
            self.assertTrue(unsupported(source,phrase))
        self.assertFalse(unsupported(source,'规模三千人，近七十名跑友。'))
        first='如果只看这一个数字我们能知道什么？'
        self.assertEqual(unique_lines(source,first+'三千人报名。错。什么是新问题？',first),'什么是新问题？')

    def test_exchange_has_context_and_preserves_reviewed_limits(self):
        facts=['清晨在山脚集合，阳光越过屋檐落在草地上。',
               '领队拿出地图，在路边石头上比较两条不同的上山路线。',
               '有人从远方坐火车来，想听听清晨林子里的鸟鸣。',
               '本地的小朋友穿着蓝色雨衣，拿着满满一袋核桃。',
               '山顶的亭子朝东，正好可以看到山脚下的村子。',
               '下山之后，向导在车站介绍了后续返程安排。',
               '附近商户在公园门口开设了临时的小吃摊位。',
               '跑步爱好者也来了，主动帮助大家修好了原先不稳的栏杆。']
        source=''.join(facts)
        text='材料\n'+content.encode(dict(选题='谁来了？',待核='名单',原文摘录={'1':source},
            编审=dict(finding='一场活动在山脚下举办。',limit='暂时无法推断所有人的出发地。')))
        body='\n'.join('%s|关于%s，有什么消息？|%s%s'%(i+1,n[:5],n,n) for i,n in enumerate(facts))
        outline=[['位置',facts[0],'轻快'],['活动',facts[-1],'舒缓']]
        with patch.object(editor.tools,'write',return_value=body) as write:
            rows=editor.exchange(text,outline,None)
            self.assertIn(facts[-1],write.call_args.args[0])
            self.assertTrue(rows[0]['anchored'])
            self.assertTrue(rows[-1]['anchored'])
            self.assertIn('推断',rows[-1]['line'])
            self.assertTrue(editor.guard.unsupported(source,'人数多两倍。'))
            self.assertFalse(editor.guard.unsupported('去年是今年的2倍。','去年是今年的二倍。'))
        with patch.object(editor.tools,'write',return_value='1|山脚下|轻快\n2|回程|舒缓'):
            self.assertEqual(editor.name_chapters(rows,outline,None)[1][0],'回程')
            self.assertEqual(rows[-1]['chapter'],'回程')
        with patch.object(editor.tools,'write',return_value='1|谁来了？|没有人。'):
            with self.assertRaisesRegex(ValueError,'不足'):
                editor.exchange(text,outline,None)

    def test_do_not_replace_questions_or_generalize_case_studies(self):
        rows=[dict(line='谁会来？张女士打算来玩一天。'),dict(line='她说她想看看沿途的风景。')]
        proposed='1|张女士打算来一天，看看沿途的风景。\n2|部分受访者表示想去看看沿途的风景。'
        with patch.object(editor.tools,'write',return_value=proposed):
            self.assertEqual(editor.revise('资料',rows,None),[])
        self.assertIn('？',rows[0]['line'])
        self.assertNotIn('部分',rows[1]['line'])

    def test_long_sentence_never_yields_a_truncated_headline(self):
        preamble='沿着海边一直走，有时候什么都看不到，但有时候又会看到有人在观测海平面'
        question='潮水为什么每天都在变化？'
        self.assertEqual(editor.complete_questions(preamble+question),[])
        self.assertEqual(editor.complete_questions(preamble+'：'+question),[question])
        self.assertEqual(editor.complete_questions('普通陈述。'+question+'\n'+question),[question])

    def test_headline_questions_cannot_invent_an_outcome(self):
        text='河源马拉松沿滨江赛道举行。总规模一万人，半程马拉松七千人。'
        self.assertTrue(editor.grounded(text,'河源马拉松，半程马拉松七千人'))
        self.assertFalse(editor.grounded(text,'河源马拉松，谁在中途退场？'))
        self.assertFalse(editor.grounded(text,'河源马拉松，半程马拉松九千人？'))
        p=dict(documents=dict(topic=TOPIC,copy=dict(body=text),script=dict(shots=[
            dict(chapter='沿江起跑',line=text)])),research=dict(study=dict(finding=text,limit='完赛人数未知。')))
        with patch.object(editor.tools,'write',return_value='标题|河源马拉松谁选择了停步？\n封面|中途退场\n简介|河源马拉松沿滨江赛道举行。|谁在中途退场？'):
            value=editor.packaging(p,None)
        self.assertNotIn('退场',str(value))
        self.assertNotIn('停步',str(value))
        self.assertIn('完赛人数未知',str(value))

    def test_headline_claim_needs_same_statement_as_code(self):
        source='原有A组改用B标识。C组新线路提速。'
        self.assertFalse(editor.headline(source,'A组改用B标识提速'))
        self.assertFalse(editor.headline(source,'X组新线路提速'))
        self.assertTrue(editor.headline(source,'原有A组改用B标识'))

    def test_only_spoken_labels_and_no_literal_sound_props(self):
        line='发令枪一响，跑者出发。香港一行来了近七十名跑友。'
        rows=[dict(chapter='山海',prompt='start, gun firing, runners in waves',
                   labels=['外籍','热情'],title='跑者出发',line=line)]
        outline=editor.visual_evidence(rows,[['山海',line,'舒缓']],line)
        self.assertEqual(outline[0][0],'跑者出发')
        self.assertEqual(rows[0]['labels'][0],'近七十名跑友')
        self.assertTrue(all(x in line for x in rows[0]['labels']))
        self.assertNotRegex(rows[0]['prompt'],'gun|waves')
        self.assertIn('start line',rows[0]['prompt'])

    def test_market_metaphors_do_not_trigger_sports_artwork(self):
        line='芯片赛道有了新的合作伙伴。'
        row=dict(chapter='芯片赛道',title='芯片赛道',labels=['冠军','合作伙伴'],line=line,prompt='a computer chip')
        editor.visual_evidence([row],[[row['chapter'],line,'轻快']],line)
        self.assertEqual(row['prompt'],'a computer chip')
        self.assertNotIn('冠军',row['labels'])
