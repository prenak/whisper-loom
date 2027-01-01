import AVFoundation
import Cocoa
import Foundation

// MARK: - JSON-Lines Output Helper

let outputLock = NSLock()

func emit(_ dict: [String: Any]) {
    outputLock.lock()
    defer { outputLock.unlock() }
    guard let data = try? JSONSerialization.data(withJSONObject: dict, options: []),
          let line = String(data: data, encoding: .utf8)
    else { return }
    FileHandle.standardOutput.write(Data((line + "\n").utf8))
    fflush(stdout)
}

// MARK: - Permissions

func microphoneStatusString() -> String {
    switch AVCaptureDevice.authorizationStatus(for: .audio) {
    case .authorized:
        return "granted"
    case .denied, .restricted:
        return "denied"
    case .notDetermined:
        return "not_determined"
    @unknown default:
        return "not_determined"
    }
}

func emitPermissions() {
    emit([
        "event": "permissions",
        "accessibility": AXIsProcessTrusted(),
        "microphone": microphoneStatusString(),
    ])
}

// MARK: - Audio Recorder (16 kHz, 16-bit mono PCM WAV + live RMS)

final class AudioRecorder {
    private var engine: AVAudioEngine?
    private var audioFile: AVAudioFile?
    private var converter: AVAudioConverter?
    private var currentPath: String?
    private var lastLevelEmit: TimeInterval = 0
    private let fileQueue = DispatchQueue(label: "whisper-loom.audio-file")

    func start() -> String? {
        stop(deleteFile: true)

        let status = AVCaptureDevice.authorizationStatus(for: .audio)
        if status == .denied || status == .restricted {
            emit(["event": "error", "message": "Microphone permission denied"])
            return nil
        }

        let engine = AVAudioEngine()
        let inputNode = engine.inputNode
        let inputFormat = inputNode.outputFormat(forBus: 0)
        guard inputFormat.sampleRate > 0, inputFormat.channelCount > 0 else {
            emit(["event": "error", "message": "No active microphone input device"])
            return nil
        }

        guard let targetFormat = AVAudioFormat(
            commonFormat: .pcmFormatInt16,
            sampleRate: 16000,
            channels: 1,
            interleaved: true
        ) else {
            emit(["event": "error", "message": "Failed to create 16kHz PCM format"])
            return nil
        }

        guard let converter = AVAudioConverter(from: inputFormat, to: targetFormat) else {
            emit(["event": "error", "message": "Failed to initialize audio converter"])
            return nil
        }

        let path = "/tmp/whisper-loom-\(UUID().uuidString.lowercased()).wav"
        let url = URL(fileURLWithPath: path)
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: 16000.0,
            AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 16,
            AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false,
        ]

        do {
            let file = try AVAudioFile(
                forWriting: url,
                settings: settings,
                commonFormat: .pcmFormatInt16,
                interleaved: true
            )
            self.audioFile = file
            self.converter = converter
            self.currentPath = path
            self.engine = engine
            self.lastLevelEmit = 0

            inputNode.installTap(onBus: 0, bufferSize: 1024, format: inputFormat) { [weak self] buffer, _ in
                self?.processBuffer(buffer, targetFormat: targetFormat)
            }

            engine.prepare()
            try engine.start()
            return path
        } catch {
            stop(deleteFile: true)
            emit(["event": "error", "message": "Failed to start recording: \(error.localizedDescription)"])
            return nil
        }
    }

    private func processBuffer(_ buffer: AVAudioPCMBuffer, targetFormat: AVAudioFormat) {
        // Compute RMS from float channel data for pill waveform (~20 Hz)
        let now = ProcessInfo.processInfo.systemUptime
        if now - lastLevelEmit >= 0.05 {
            lastLevelEmit = now
            var rms: Float = 0
            if let ch = buffer.floatChannelData?[0] {
                let count = Int(buffer.frameLength)
                if count > 0 {
                    var sum: Float = 0
                    for i in 0..<count {
                        let s = ch[i]
                        sum += s * s
                    }
                    rms = sqrt(sum / Float(count))
                }
            }
            let normalized = min(1.0, max(0.0, Double(rms) * 8.0))
            emit(["event": "level", "rms": (normalized * 1000).rounded() / 1000])
        }

        fileQueue.async { [weak self] in
            guard let self = self, let file = self.audioFile, let converter = self.converter else { return }
            let ratio = targetFormat.sampleRate / buffer.format.sampleRate
            let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 64
            guard let converted = AVAudioPCMBuffer(pcmFormat: targetFormat, frameCapacity: capacity) else { return }

            var consumed = false
            var convError: NSError?
            let inputBlock: AVAudioConverterInputBlock = { _, outStatus in
                if consumed {
                    outStatus.pointee = .noDataNow
                    return nil
                }
                consumed = true
                outStatus.pointee = .haveData
                return buffer
            }

            converter.convert(to: converted, error: &convError, withInputFrom: inputBlock)
            if convError == nil && converted.frameLength > 0 {
                try? file.write(from: converted)
            }
        }
    }

    @discardableResult
    func stop(deleteFile: Bool) -> String? {
        if let engine = self.engine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            self.engine = nil
        }

        let path = self.currentPath
        fileQueue.sync {
            self.audioFile = nil
            self.converter = nil
        }
        self.currentPath = nil

        if deleteFile, let p = path {
            try? FileManager.default.removeItem(atPath: p)
            return nil
        }
        return path
    }
}

// MARK: - Clipboard-Preserving Paste

func performPaste(text: String, restoreClipboard: Bool) {
    DispatchQueue.main.async {
        let pb = NSPasteboard.general
        let previousString = restoreClipboard ? pb.string(forType: .string) : nil
        let previousChangeCount: Int

        pb.clearContents()
        let wrote = pb.setString(text, forType: .string)
        previousChangeCount = pb.changeCount

        guard wrote else {
            emit(["event": "paste_done", "ok": false, "error": "Failed to write to clipboard"])
            return
        }

        guard let source = CGEventSource(stateID: .combinedSessionState),
              let vDown = CGEvent(keyboardEventSource: source, virtualKey: 9, keyDown: true),
              let vUp = CGEvent(keyboardEventSource: source, virtualKey: 9, keyDown: false)
        else {
            emit(["event": "paste_done", "ok": false, "error": "Failed to construct Cmd+V CGEvent"])
            return
        }

        vDown.flags = .maskCommand
        vUp.flags = .maskCommand

        // Short delay so the active app sees the updated pasteboard before Cmd+V
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) {
            vDown.post(tap: .cghidEventTap)
            vUp.post(tap: .cghidEventTap)

            if restoreClipboard, let prev = previousString {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                    if pb.changeCount == previousChangeCount {
                        pb.clearContents()
                        pb.setString(prev, forType: .string)
                    }
                    emit(["event": "paste_done", "ok": true])
                }
            } else {
                emit(["event": "paste_done", "ok": true])
            }
        }
    }
}

// MARK: - Global Fn / Esc Event Tap State

final class HotkeyController {
    static let shared = HotkeyController()
    let recorder = AudioRecorder()
    var eventTap: CFMachPort?

    private let minHoldMs: Double = 200.0
    private var isFnDown = false
    private var cancelledDuringHold = false
    private var fnDownUptime: TimeInterval = 0

    func cancelActiveRecording(reason: String) {
        if isFnDown {
            cancelledDuringHold = true
        }
        recorder.stop(deleteFile: true)
        emit(["event": "cancel", "reason": reason])
    }

    func handleEvent(type: CGEventType, event: CGEvent) -> Unmanaged<CGEvent>? {
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if let tap = eventTap {
                CGEvent.tapEnable(tap: tap, enable: true)
            }
            return Unmanaged.passUnretained(event)
        }

        if type == .flagsChanged {
            let keyCode = event.getIntegerValueField(.keyboardEventKeycode)
            if keyCode == 63 { // Hardware Fn / Globe key
                let fnFlagActive = event.flags.contains(.maskSecondaryFn)
                if fnFlagActive && !isFnDown {
                    isFnDown = true
                    cancelledDuringHold = false
                    fnDownUptime = ProcessInfo.processInfo.systemUptime
                    let startedPath = recorder.start()
                    if startedPath != nil {
                        emit([
                            "event": "fn_down",
                            "ts": Int(Date().timeIntervalSince1970 * 1000),
                        ])
                    } else {
                        isFnDown = false
                    }
                } else if !fnFlagActive && isFnDown {
                    isFnDown = false
                    let durationMs = Int((ProcessInfo.processInfo.systemUptime - fnDownUptime) * 1000.0)
                    if cancelledDuringHold {
                        cancelledDuringHold = false
                        recorder.stop(deleteFile: true)
                    } else if Double(durationMs) < minHoldMs {
                        recorder.stop(deleteFile: true)
                        emit(["event": "cancel", "reason": "too_short"])
                    } else if let wavPath = recorder.stop(deleteFile: false) {
                        emit([
                            "event": "fn_up",
                            "wavPath": wavPath,
                            "durationMs": durationMs,
                        ])
                    }
                }
            }
            return Unmanaged.passUnretained(event)
        }

        if type == .keyDown && isFnDown && !cancelledDuringHold {
            let keyCode = event.getIntegerValueField(.keyboardEventKeycode)
            if keyCode == 53 { // Escape cancels dictation and is suppressed
                cancelledDuringHold = true
                recorder.stop(deleteFile: true)
                emit(["event": "cancel", "reason": "esc"])
                return nil
            } else {
                // Any other key pressed while holding Fn (e.g. Fn+Delete, Fn+Arrows) → abort recording, pass key through
                cancelledDuringHold = true
                recorder.stop(deleteFile: true)
                emit(["event": "cancel", "reason": "combo_key"])
                return Unmanaged.passUnretained(event)
            }
        }

        return Unmanaged.passUnretained(event)
    }

    func startEventTap() {
        let mask = (1 << CGEventType.flagsChanged.rawValue) | (1 << CGEventType.keyDown.rawValue)
        guard let tap = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .defaultTap,
            eventsOfInterest: CGEventMask(mask),
            callback: { _, type, event, _ in
                HotkeyController.shared.handleEvent(type: type, event: event)
            },
            userInfo: nil
        ) else {
            emitPermissions()
            emit(["event": "error", "message": "Accessibility permission required to capture Fn key"])
            return
        }

        self.eventTap = tap
        let runLoopSource = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), runLoopSource, .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
    }
}

// MARK: - Stdin Command Loop

func startStdinLoop() {
    DispatchQueue.global(qos: .userInitiated).async {
        while let line = readLine(strippingNewline: true) {
            let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty { continue }
            guard let data = trimmed.data(using: .utf8),
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let cmd = json["cmd"] as? String
            else {
                emit(["event": "error", "message": "Invalid JSON command"])
                continue
            }

            switch cmd {
            case "ping":
                emit(["event": "pong"])
            case "check_permissions":
                emitPermissions()
            case "paste":
                let text = json["text"] as? String ?? ""
                let restore = json["restoreClipboard"] as? Bool ?? true
                performPaste(text: text, restoreClipboard: restore)
            case "cancel_recording":
                DispatchQueue.main.async {
                    HotkeyController.shared.cancelActiveRecording(reason: "esc")
                }
            default:
                emit(["event": "error", "message": "Unknown command: \(cmd)"])
            }
        }
        exit(0)
    }
}

// MARK: - Entrypoint

startStdinLoop()
HotkeyController.shared.startEventTap()
emitPermissions()
emit(["event": "ready"])
CFRunLoopRun()
