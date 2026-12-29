// Optional local screen text. The model never receives the original frames.
import AVFoundation
import Vision
import Foundation

let args = CommandLine.arguments
guard args.count > 2 else { exit(2) }
let asset = AVURLAsset(url: URL(fileURLWithPath: args[1]))
let reader = AVAssetImageGenerator(asset: asset)
reader.appliesPreferredTrackTransform = true
reader.maximumSize = CGSize(width: 2048, height: 2048)
reader.requestedTimeToleranceBefore = .zero
reader.requestedTimeToleranceAfter = CMTime(seconds: 0.2, preferredTimescale: 600)
for arg in args.dropFirst(2) {
    autoreleasepool {
        guard let seconds = Double(arg), seconds >= 0 else { return }
        var actual = CMTime.zero
        do {
            let image = try reader.copyCGImage(at: CMTime(seconds: seconds, preferredTimescale: 600), actualTime: &actual)
            let request = VNRecognizeTextRequest()
            request.recognitionLanguages = ["zh-Hans", "en-US"]
            request.recognitionLevel = .accurate
            request.usesLanguageCorrection = false
            try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
            let found = (request.results ?? []).sorted {
                $0.boundingBox.height > $1.boundingBox.height
            }
            var lines = [String]()
            for item in found {
                guard let c = item.topCandidates(1).first, c.confidence >= 0.48 else { continue }
                let s = c.string.trimmingCharacters(in: .whitespacesAndNewlines)
                if s.count >= 3 && s.count <= 62 && !lines.contains(s) { lines.append(s) }
                if lines.count == 26 { break }
            }
            let result: [String: Any] = ["at":actual.seconds, "lines":lines]
            var bytes = try JSONSerialization.data(withJSONObject: result)
            bytes.append(10)
            FileHandle.standardOutput.write(bytes)
        } catch { return }
    }
}
