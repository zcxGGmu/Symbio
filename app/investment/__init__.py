"""Investment evidence identity and time rules. Existing operations keep their desk routes."""
from datetime import datetime, timedelta, timezone
import hashlib
import json

CN = timezone(timedelta(hours=8))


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
    if d['op'] in ('investCommitmentPreview','investCommitmentGenerate'):
        from . import commitments
        return commitments.action(d)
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


ACTIONS = {'investCapacity':capacity,'investSources':market,'investDirectory':market,'investQuotes':market,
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
           'investLedgerReviewDecision':focus,
           'investLedgerRetro':periodic,'investLedgerRetroSave':periodic,
           'investLedgerRetroFeedback':periodic,'investLedgerRetroHistory':periodic,
           'investLedgerRetroPreview':periodic,'investLedgerRetroGenerate':periodic,
           'investLedgerIdeaSave':personal,'investLedgerDailyPrefs':focus,
           'investLedgerDailyPreview':focus,'investLedgerDailyGenerate':focus,
           'investLedgerDailyHistory':focus}
