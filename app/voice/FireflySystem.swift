import Foundation
import AppKit
import EventKit

// Only the parent application's private service pipe can request these operations.
@objc final class FireflySystem: NSObject {
    @objc(handle:available:reply:)
    static func handle(_ encoded: String, available: Bool, reply: @escaping (String) -> Void) {
        guard let bytes = Data(base64Encoded: encoded),
              let p = try? JSONSerialization.jsonObject(with: bytes) as? [String:Any],
              let id = p["id"] as? String, id.range(of: "^[a-f0-9]{32}$", options:.regularExpression) != nil,
              let tool = p["tool"] as? String, let limit = p["deadline"] as? Double else { return }
        guard available else {
            reply("TOOL_RESULT \(id) cancelled\n")
            return
        }
        Task { @MainActor in
            #if QA
            let result = "simulated"
            #else
            let result = await perform(tool, p, limit)
            #endif
            reply("TOOL_RESULT \(id) \(result)\n")
        }
    }

    @MainActor private static func perform(_ tool:String, _ p:[String:Any], _ limit:Double) async -> String {
        guard p["practice"] as? Bool == false, Date().timeIntervalSince1970 < limit,
              NSApp.isActive else { return "cancelled" }
        if tool=="finder", let path=p["path"] as? String, path.hasSuffix("/导出/team") {
            return NSWorkspace.shared.open(URL(fileURLWithPath:path,isDirectory:true)) ? "done":"failed"
        }
        if tool=="browser", let raw=p["url"] as? String, let url=URL(string:raw),
           url.scheme=="https", url.host != nil, url.user==nil, url.password==nil {
            return NSWorkspace.shared.open(url) ? "done":"failed"
        }
        guard ["calendar","reminder"].contains(tool), let title=p["title"] as? String,
              let epoch=p["epoch"] as? Double, let minutes=p["minutes"] as? Int,
              epoch>Date().timeIntervalSince1970 else { return "failed" }
        let date=Date(timeIntervalSince1970:epoch), event=tool=="calendar", store=EKEventStore()
        do {
            let granted:Bool
            if event { granted = try await store.requestWriteOnlyAccessToEvents() }
            else { granted = try await store.requestFullAccessToReminders() }
            guard granted, let target=event ? store.defaultCalendarForNewEvents : store.defaultCalendarForNewReminders(),
                  target.allowsContentModifications else { return "failed" }
            let alert=NSAlert()
            alert.messageText=event ? "确认新建一项日程" : "确认新建一条提醒"
            let time=DateFormatter.localizedString(from:date,dateStyle:.medium,timeStyle:.short)
            let duration=event ? "　·　\(minutes) 分钟" : ""
            alert.informativeText="\(title)\n\(time)\(duration)\n\(target.source?.title ?? "本机")　/　\(target.title)\n此账户可能同步到其他设备。"
            alert.addButton(withTitle:"取消")
            alert.addButton(withTitle:"确认新增")
            guard Date().timeIntervalSince1970<limit, alert.runModal() == .alertSecondButtonReturn,
                  Date().timeIntervalSince1970<min(epoch,limit) else { return "cancelled" }
            if event {
                let item=EKEvent(eventStore:store)
                item.calendar=target
                item.title=title
                item.startDate=date
                item.endDate=date.addingTimeInterval(Double(minutes)*60)
                try store.save(item,span:.thisEvent,commit:true)
            } else {
                let item=EKReminder(eventStore:store)
                item.calendar=target
                item.title=title
                item.dueDateComponents=Calendar.current.dateComponents([.calendar,.timeZone,.year,.month,.day,.hour,.minute],from:date)
                item.addAlarm(EKAlarm(absoluteDate:date))
                try store.save(item,commit:true)
            }
            return "done"
        } catch { return "failed" }
    }
}
