
import { GoogleGenerativeAI } from "@google/generative-ai";
import { GoogleAIFileManager } from "@google/generative-ai/server";
import OpenAI from "openai";
import axios from "axios";
import fs from "fs";
import path from "path";
import FormData from "form-data";
import { STT_PROMPT } from "./constants";
import { v4 as uuidv4 } from "uuid";
import ffmpeg from "fluent-ffmpeg";
import ffmpegPath from "ffmpeg-static";

// Configure ffmpeg
if (ffmpegPath) {
    ffmpeg.setFfmpegPath(ffmpegPath);
}

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || "";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3-pro";
const ELEVENLABS_MODEL = "scribe_v2";

export class STTService {
  static async runGemini(filePath: string, promptText: string = STT_PROMPT): Promise<string> {
    try {
      if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is missing");

      // Verify extension. simple rename if needed for mime-type detection?
      // Google FileManager relies on extension or explicit mimeType.
      
      const fileManager = new GoogleAIFileManager(GEMINI_API_KEY);
      const uploadResult = await fileManager.uploadFile(filePath, {
        mimeType: "audio/mp3", // We just claim it's mp3, often works for m4a too, or we can detect.
        displayName: "stt_sample",
      });

      let file = await fileManager.getFile(uploadResult.file.name);
      
      const startTime = Date.now();
      while (file.state === "PROCESSING") {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        file = await fileManager.getFile(uploadResult.file.name);
         if (Date.now() - startTime > 300000) { // 5 min
            throw new Error("Gemini upload timed out");
         }
      }

      if (file.state === "FAILED") {
        throw new Error("Gemini File Processing Failed");
      }

      const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
      
      const result = await model.generateContent([
        {
          fileData: {
            mimeType: file.mimeType,
            fileUri: file.uri,
          },
        },
        { text: promptText }
      ]);

      try { await fileManager.deleteFile(file.name); } catch(e) {}

      return result.response.text();
    } catch (e: any) {
      console.error(e);
      const errorMsg = e.response?.data?.error?.message || e.message;
      return `Gemini Error: ${errorMsg}`;
    }
  }

  static async runOpenAI(filePath: string, promptText: string = "Korean dental clinic conversation"): Promise<string> {
    try {
      if (!OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is missing");

      const openai = new OpenAI({ apiKey: OPENAI_API_KEY });
      const stats = fs.statSync(filePath);
      const fileSizeInBytes = stats.size;
      const MAX_SIZE = 25 * 1024 * 1024;

      if (fileSizeInBytes < MAX_SIZE) {
        return await STTService._transcribeSegment(openai, filePath, promptText);
      } else {
        console.log(`OpenAI: File size ${fileSizeInBytes} exceeds limit. Splitting with ffmpeg...`);
        
        const chunkDir = path.join(path.dirname(filePath), "chunks_" + uuidv4());
        if (!fs.existsSync(chunkDir)) fs.mkdirSync(chunkDir);

        try {
            // Split audio into 10-minute segments (approx 10MB for mp3/m4a usually) using ffmpeg
            // We use standard segmenter
            const segmentPattern = path.join(chunkDir, "segment_%03d.mp3");
            
            await new Promise((resolve, reject) => {
                ffmpeg(filePath)
                .outputOptions([
                    "-f segment",
                    "-segment_time 600", // 10 minutes
                    "-c:a libmp3lame",   // re-encode to mp3 to ensure compatibility and size
                    "-b:a 128k"
                ])
                .output(segmentPattern)
                .on("end", resolve)
                .on("error", reject)
                .run();
            });

            // Process chunks
            const files = fs.readdirSync(chunkDir).sort();
            let combinedTranscript = "";

            for (let i = 0; i < files.length; i++) {
                const chunkPath = path.join(chunkDir, files[i]);
                console.log(`Processing OpenAI chunk ${i+1}/${files.length}: ${files[i]}`);
                
                const segmentPrompt = i === 0 ? promptText : `(Continuation) ${promptText}`;
                const text = await STTService._transcribeSegment(openai, chunkPath, segmentPrompt);
                combinedTranscript += text + "\n";
            }
            
            return combinedTranscript;

        } catch (err: any) {
            console.error("FFmpeg splitting failed:", err);
            return `OpenAI Splitting Error: ${err.message}`;
        } finally {
            try { 
                fs.readdirSync(chunkDir).forEach(f => fs.unlinkSync(path.join(chunkDir, f)));
                fs.rmdirSync(chunkDir); 
            } catch(e) {}
        }
      }
    } catch (e: any) {
      console.error(e);
      return `OpenAI Error: ${e.message}`;
    }
  }

  private static async _transcribeSegment(openai: OpenAI, fpath: string, prompt: string) {
     const transcription = await openai.audio.transcriptions.create({
          file: fs.createReadStream(fpath),
          model: "whisper-1",
          response_format: "text",
          prompt: prompt,
     });
     return transcription as unknown as string;
  }

  static async runElevenLabs(filePath: string): Promise<string> {
    try {
      if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY is missing");
      
      const data = new FormData();
      data.append("model_id", ELEVENLABS_MODEL);
      // ElevenLabs Scribe uses 'eng' or 'kor' ? Docs say ISO-639-1 or 3. 'ko' usually works but let's check.
      // Scribe v2 might auto-detect. But 'ko' is safe.
      // NOTE: File extension usually matters for FormData to infer content-type.
      const fileStream = fs.createReadStream(filePath);
      
      data.append("file", fileStream);
      data.append("language_code", "ko");
      data.append("diarize", "true");

      const response = await axios.post("https://api.elevenlabs.io/v1/speech-to-text", data, {
        headers: {
          ...data.getHeaders(),
          "xi-api-key": ELEVENLABS_API_KEY.trim(), // Ensure no whitespace
        },
      });

      return STTService.formatElevenLabs(response.data);
    } catch (e: any) {
      console.error(e);
      const msg = e.response?.data?.detail?.message || e.message;
      return `ElevenLabs Error: ${msg}`;
    }
  }

  private static formatElevenLabs(data: any): string {
    try {
        const words = data.words || [];
        if (!words.length) return data.text || "No text found";

        const formattedLines = [];
        let currentSpeaker: string | null = null;
        let segmentText: string[] = [];
        let segmentStartTime = 0.0;

        for (const word of words) {
            const text = word.text || '';
            const speaker = word.speaker_id || 'Unknown';
            const start = word.start || 0.0;

            if (currentSpeaker === null) {
                currentSpeaker = speaker;
                segmentStartTime = start;
            }

            if (speaker !== currentSpeaker) {
                const date = new Date(0);
                date.setSeconds(segmentStartTime);
                const timeStr = date.toISOString().substr(14, 5);
                
                const fullLine = segmentText.join("").trim();
                formattedLines.push(`[${timeStr}] ${currentSpeaker}: ${fullLine}`);

                currentSpeaker = speaker;
                segmentText = [text];
                segmentStartTime = start;
            } else {
                segmentText.push(text);
            }
        }

        if (segmentText.length) {
            const date = new Date(0);
            date.setSeconds(segmentStartTime);
            const timeStr = date.toISOString().substr(14, 5);
            const fullLine = segmentText.join("").trim();
            formattedLines.push(`[${timeStr}] ${currentSpeaker}: ${fullLine}`);
        }

        return formattedLines.join("\n");
    } catch (e: any) {
        return `Formatting Error: ${e.message}`;
    }
  }
}
