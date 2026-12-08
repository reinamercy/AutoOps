import Foundation
import FoundationModels

struct Request: Decodable {
    let instructions: String
    let evidence: String
    let maxTokens: Int
}

struct Result: Encodable {
    let content: String?
    let promptTokens: Int?
    let instructionTokens: Int?
    let returnedTokens: Int?
    let generationMs: Double?
    let error: String?
}

@main struct ModelRunner {
    static func main() async {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let model = SystemLanguageModel.default
        for line in AnyIterator({ readLine() }) {
            let result: Result
            do {
                let request = try JSONDecoder().decode(Request.self, from: Data(line.utf8))
                let instructions = Instructions(request.instructions)
                let prompt = Prompt(request.evidence)
                let session = LanguageModelSession(model: model, instructions: instructions)
                let start = DispatchTime.now().uptimeNanoseconds
                let options = GenerationOptions(sampling: .greedy, maximumResponseTokens: request.maxTokens)
                let response = try await session.respond(to: prompt, options: options)
                let millis = Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000
                result = await Result(content: response.content,
                                      promptTokens: try? model.tokenCount(for: prompt),
                                      instructionTokens: try? model.tokenCount(for: instructions),
                                      returnedTokens: try? model.tokenCount(for: Prompt(response.content)),
                                      generationMs: millis, error: nil)
            } catch {
                result = Result(content: nil, promptTokens: nil, instructionTokens: nil,
                                returnedTokens: nil, generationMs: nil, error: String(describing: error))
            }
            if let data = try? encoder.encode(result) {
                FileHandle.standardOutput.write(data)
                FileHandle.standardOutput.write(Data([0x0a]))
            }
        }
    }
}
