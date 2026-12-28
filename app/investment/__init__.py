"""Investment evidence identity and time rules. Existing operations keep their desk routes."""
from datetime import datetime, timedelta, timezone
import hashlib
import json

CN = timezone(timedelta(hours=8))


def model_json(text):
    """Decode a model reply before the per-task shape, evidence and scope checks."""
    def unique(pairs):
        obj=dict(pairs)
        if len(obj)!=len(pairs):
            raise ValueError('模型回复包含重复字段。')
        return obj
    try:
        if type(text) is not str:
            raise ValueError()
        value=json.loads(text,object_pairs_hook=unique)
        # Escaped lone surrogates and non-finite numbers must never reach a snapshot.
        json.dumps(value,ensure_ascii=False,allow_nan=False).encode('utf-8')
        return value
    except (ValueError,RecursionError,TypeError):
        raise ValueError('模型没有返回可核验的结构，未保存本轮。') from None


def fingerprint(value):
    raw = json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(',', ':'))
    return hashlib.sha256(raw.encode()).hexdigest()


def observation(code, uid, doc, acquired=None, *, precision='minute', earlier=()):
    """Record the supplied publication precision separately from the local replay boundary."""
    released = doc['date']+'T'+doc['time']
    published = {'date': doc['date'], 'minute': released, 'unknown': None}[precision]
    seen = acquired.astimezone(CN) if acquired else None
    if seen and published:
        boundary = datetime.fromisoformat(published).replace(tzinfo=CN)
        if precision == 'date':
            boundary += timedelta(days=1)
        visible = max(boundary, seen)
    else:
        visible = seen
    meta = dict(published=published, precision=precision,
                acquired=seen.isoformat() if seen else None,
                visible=visible.isoformat() if visible else None, revision=len(earlier)+1)
    # Source and security are part of the identity, even when two issuers use identical text.
    meta['version'] = fingerprint([code, uid, doc, meta])
    return dict(doc, uid=uid, evidence=meta)


def as_of(versions, cutoff):
    """Versions are in ingestion order. Material with unknown provenance is current-only."""
    if cutoff.tzinfo is None:
        raise ValueError('查询时间需要时区。')
    for entry in reversed(versions):
        since = entry['evidence']['visible']
        if since and datetime.fromisoformat(since) <= cutoff:
            return entry
    return None

def capacity(d):
    from invest_store import capacity as inspect
    return inspect(d)


def market(d):
    from . import sources
    if d['op']=='investDirectory':
        sources.reserve((d['practice'],'directory'),0.5)
        return sources.search(d)
    if d['op']=='investQuotes':
        result=sources.quotes(d)
        if d.get('monitor') is True and result['items']:
            from . import alerts
            result['batch']=alerts.remember(d['practice'],result['items'])
        result['items']=[{k:v for k,v in item.items() if k!='original'} for item in result['items']]
        return result
    if d['op']=='investMinutes':
        return sources.intraday(d)
    return sources.capabilities(d)


def calendar_action(d):
    from . import research_calendar
    return research_calendar.action(d)


def focus(d):
    if d['op']=='investLedgerReviewDecision':
        from . import thesis_review
        return thesis_review.decide(d)
    if d['op']!='investLedgerFocus':
        from . import personal_daily
        return personal_daily.action(d)
    from . import relevance
    return relevance.action(d)


def statement(d):
    from . import statements, financial_review
    if d['op'] in ('investCounterStudy','investCounterPreview','investCounterGenerate'):
        from . import counter_review
        return counter_review.action(d)
    if d['op'] in ('investPeerMatrix','investPeerPreview','investPeerGenerate'):
        from . import comparisons
        return comparisons.action(d)
    if d['op'] in ('investCommitmentPreview','investCommitmentGenerate'):
        from . import commitments
        return commitments.action(d)
    if d['op'] in ('investReportSearch','investJointPreview','investJointGenerate'):
        return financial_review.joint(d)
    if d['op'] in ('investFinancialPreview','investFinancialGenerate'):
        return financial_review.review(d)
    return financial_review.enrich(statements.action(d))


def news(d):
    if d['op']=='investEventWindow':
        from . import impact
        return impact.event_window(d)
    from . import wire
    return wire.action(d)


def multiples(d):
    from . import valuation
    return valuation.action(d)


def paper_action(d):
    from . import paper
    return paper.action(d)


def hypothesis_action(d):
    from . import hypothesis as module
    return module.action(d)


def experiment_action(d):
    from . import experiments
    return experiments.action(d)


def industry_action(d):
    from . import industry
    return industry.action(d)


def company_index(d):
    from . import company_archive as index
    return index.action(d)


def research_report(d):
    if d['op'] in ('investReportIdeaPreview','investReportIdeaGenerate'):
        from . import report_ideas
        return report_ideas.action(d)
    if d['op'] not in ('investReportSave','investReportDraft','investReportList','investReportRead'):
        from . import research_versions
        return research_versions.action(d)
    from . import research_archive
    return research_archive.action(d)


def research_step(d):
    from . import research_ai
    return research_ai.action(d)


def research_evidence_read(d):
    from . import research_evidence
    return research_evidence.action(d)


def research_run(d):
    from . import research_runs
    return research_runs.action(d)


def strategy_run(d):
    from . import strategy
    return strategy.action(d)


def match(d):
    from . import matching
    return matching.action(d)


def sample(d):
    from . import samples
    return samples.action(d)


def periodic(d):
    from . import retrospective as reports
    return reports.action(d)


def personal(d):
    from . import ledger
    return ledger.action(d)


def watch(d):
    from invest_store import save_watch
    return save_watch(d)


def alert(d):
    from . import alerts
    return {'investAlerts':alerts.inbox,'investAlertRules':alerts.configure,
            'investAlertDetail':alerts.signal_action,'investAlertPermit':alerts.permit,
            'investAlertPreview':alerts.review,'investAlertGenerate':alerts.review,
            'investAlertAuto':alerts.review}[d['op']](d)


def discovery_action(d):
    from . import discovery
    return discovery.action(d)


ACTIONS = {'investExperimentPreview':experiment_action,'investExperimentGenerate':experiment_action,
           'investExperimentCheck':experiment_action,'investExperimentRun':experiment_action,
           'investExperimentList':experiment_action,'investExperimentRead':experiment_action,
           'investExperimentReplay':experiment_action,'investExperimentCatalog':experiment_action,
           'investExperimentPlan':experiment_action,'investExperimentConfirm':experiment_action,
           'investIndustryRead':industry_action,'investIndustrySave':industry_action,
           'investRelationRead':industry_action,'investRelationSave':industry_action,'investRelationRemove':industry_action,
           'investIndustryImpact':industry_action,'investLedgerIndustry':industry_action,
           'investIndustryMatrix':industry_action,
           'investIndustryMaterials':industry_action,'investIndustryPage':industry_action,
           'investIndustryPin':industry_action,'investIndustryUnpin':industry_action,
           'investIndustryPreview':industry_action,'investIndustryGenerate':industry_action,
           'investCompanyArchive':company_index,'investResearchLibrary':company_index,
           'investCapacity':capacity,'investDiscover':discovery_action,
           'investDiscoveryFeedback':discovery_action,'investSources':market,'investDirectory':market,'investQuotes':market,
           'investReportIdeaPreview':research_report,'investReportIdeaGenerate':research_report,
           'investReportSources':research_report,
           'investReportExcerpts':research_report,
           'investReportUpdate':research_report,
           'investReportAppend':research_report,
           'investReportCompare':research_report,
           'investReportAskPreview':research_report,
           'investReportAskGenerate':research_report,
           'investReportSave':research_report,'investReportList':research_report,
           'investReportRead':research_report,'investReportDraft':research_report,
           'investStepPreview':research_step,'investStepGenerate':research_step,
           'investEvidenceRead':research_evidence_read,'investCalculationRead':research_evidence_read,
           'investRunStart':research_run,'investRunRead':research_run,'investRunList':research_run,
           'investRunCancel':research_run,'investRunPause':research_run,
           'investRunResume':research_run,'investRunRevoke':research_run,
           'investPaperList':paper_action,'investPaperRead':paper_action,'investPaperCreate':paper_action,
           'investPaperPlan':paper_action,'investPaperSubmit':paper_action,'investPaperCancel':paper_action,
           'investPaperMatch':paper_action,'investPaperAdvance':paper_action,
           'investHypothesisPreview':hypothesis_action,'investHypothesisGenerate':hypothesis_action,
           'investHypothesisRun':hypothesis_action,'investHypothesisList':hypothesis_action,
           'investHypothesisRead':hypothesis_action,'investHypothesisReviewPreview':hypothesis_action,
           'investHypothesisReviewGenerate':hypothesis_action,
           'investStrategyCatalog':strategy_run,'investStrategyRun':strategy_run,'investStrategySave':strategy_run,
           'investStrategyRead':strategy_run,'investStrategyList':strategy_run,'investStrategyReplay':strategy_run,
           'investMatch':match,'investMatchSave':match,'investMatchList':match,'investMatchRead':match,
           'investSample':sample,'investSampleFreeze':sample,'investSampleRead':sample,
           'investSampleList':sample,'investSamplePlan':sample,'investSamplePreview':sample,
           'investSampleImport':sample,
           'investWire':news,'investWireSync':news,'investWireLink':news,
           'investEventWindow':news,
           'investStatements':statement,'investStatementSync':statement,'investStatementLocate':statement,
           'investCounterStudy':statement,'investCounterPreview':statement,'investCounterGenerate':statement,
           'investPeerMatrix':statement,'investPeerPreview':statement,'investPeerGenerate':statement,
           'investReportSearch':statement,'investJointPreview':statement,'investJointGenerate':statement,
           'investFinancialPreview':statement,'investFinancialGenerate':statement,
           'investCommitmentPreview':statement,'investCommitmentGenerate':statement,
           'investValuation':multiples,'investValuationSync':multiples,
           'investWatch':watch,'investMinutes':market,'investAlerts':alert,'investAlertRules':alert,
           'investAlertDetail':alert,'investAlertPermit':alert,'investAlertPreview':alert,
           'investAlertGenerate':alert,'investAlertAuto':alert,
           'investLedgerStatus':personal,'investLedgerOpen':personal,'investLedgerLock':personal,
           'investLedgerAccount':personal,'investLedgerPost':personal,'investLedgerColumns':personal,
           'investLedgerPreview':personal,'investLedgerImport':personal,'investLedgerRate':personal,
           'investLedgerMark':personal,'investLedgerRules':personal,'investLedgerValue':personal,
           'investLedgerAIPreview':personal,'investLedgerAIGenerate':personal,
           'investLedgerFocus':focus,'investLedgerIdeas':personal,'investLedgerIdeaDraft':personal,
           'investLedgerCalendar':calendar_action,'investLedgerCalendarEdit':calendar_action,
           'investLedgerReviewDecision':focus,
           'investLedgerRetro':periodic,'investLedgerRetroSave':periodic,
           'investLedgerRetroFeedback':periodic,'investLedgerRetroHistory':periodic,
           'investLedgerRetroPreview':periodic,'investLedgerRetroGenerate':periodic,
           'investLedgerIdeaSave':personal,'investLedgerDailyPrefs':focus,
           'investLedgerDailyPreview':focus,'investLedgerDailyGenerate':focus,
           'investLedgerDailyHistory':focus}
