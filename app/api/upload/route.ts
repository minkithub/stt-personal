
import { NextRequest, NextResponse } from "next/server";
import { resultsStore } from "@/lib/store";
import { STTService } from "@/lib/services";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import path from "path";
import { waitUntil } from "@vercel/functions";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;
    const prompt = formData.get("prompt") as string | undefined;
    
    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const taskId = uuidv4();
    // Default to mp3 if name is missing ext
    const ext = path.extname(file.name) || ".mp3";
    const tempDir = path.join("/tmp", "stt_uploads");
    
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    
    const filePath = path.join(tempDir, `${taskId}${ext}`);
    fs.writeFileSync(filePath, buffer);

    // Initialize status
    resultsStore[taskId] = {
      status: "processing",
      gemini: "Waiting...",
      openai: "Waiting...",
      elevenlabs: "Waiting...",
      filename: file.name
    };

    // Background Task
    const processingTask = async () => {
       console.log(`Starting background processing for ${taskId}`);
       try {
          // Update status to processing
          resultsStore[taskId].gemini = "Processing...";
          resultsStore[taskId].openai = "Processing...";
          resultsStore[taskId].elevenlabs = "Processing...";

          // Create promises
          const geminiPromise = STTService.runGemini(filePath, prompt).then(res => {
              resultsStore[taskId].gemini = res;
          });
          const openaiPromise = STTService.runOpenAI(filePath, prompt || undefined).then(res => {
              resultsStore[taskId].openai = res;
          });
          const elevenPromise = STTService.runElevenLabs(filePath).then(res => {
              resultsStore[taskId].elevenlabs = res;
          });
          
          await Promise.all([geminiPromise, openaiPromise, elevenPromise]);
          
          resultsStore[taskId].status = "completed";
          console.log(`Completed processing for ${taskId}`);
          
          // Cleanup
          try { fs.unlinkSync(filePath); } catch(e) {}
          
       } catch (err) {
           console.error("Task failed", err);
           resultsStore[taskId].status = "failed";
       }
    };
    
    // Use waitUntil for Vercel, or just run valid promise for local
    waitUntil(processingTask());
    
    return NextResponse.json({ task_id: taskId });
    
  } catch (error: any) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
