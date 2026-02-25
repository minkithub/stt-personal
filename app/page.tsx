"use client";

import { useState, useRef, useEffect } from "react";
import { marked } from "marked";
import { Button, Card, CardHeader, CardBody, Textarea, Checkbox, Divider, Chip } from "@heroui/react";
import { STT_PROMPT as DEFAULT_PROMPT } from "@/lib/constants";

type ProcessingStatus = {
  status: string;
  gemini: string;
  openai: string;
  elevenlabs: string;
  filename: string;
};

export default function Home() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [processingStatus, setProcessingStatus] = useState<ProcessingStatus>({
    status: "",
    gemini: "Waiting",
    openai: "Waiting",
    elevenlabs: "Waiting",
    filename: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  
  // Prompt State
  const [useDefaultPrompt, setUseDefaultPrompt] = useState(true);
  const [promptText, setPromptText] = useState(DEFAULT_PROMPT);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync Default Prompt
  useEffect(() => {
    if (useDefaultPrompt) {
      setPromptText(DEFAULT_PROMPT);
    }
  }, [useDefaultPrompt]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files.length) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelect = (file: File) => {
    setSelectedFile(file);
    // Reset status
    setProcessingStatus({
      status: "",
      gemini: "Waiting",
      openai: "Waiting",
      elevenlabs: "Waiting",
      filename: file.name,
    });
    setTaskId(null);
    setIsLoading(false);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;

    setIsLoading(true);
    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("prompt", promptText);

    try {
      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) throw new Error("Upload failed");

      const data = await response.json();
      setTaskId(data.task_id);
    } catch (err) {
      alert("Upload failed: " + err);
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let interval: NodeJS.Timeout;

    if (taskId && processingStatus.status !== "completed" && processingStatus.status !== "failed") {
      interval = setInterval(async () => {
        try {
          const res = await fetch(`/api/status/${taskId}`);
          if (!res.ok) return;
          const data = await res.json();
          setProcessingStatus(data);

          if (data.status === "completed" || data.status === "failed") {
            setIsLoading(false);
            clearInterval(interval);
          }
        } catch (err) {
          console.error("Polling error", err);
        }
      }, 2000);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [taskId, processingStatus.status]);

  const renderContent = (content: string) => {
    if (content === "Processing...") {
        return <div className="animate-pulse h-4 bg-gray-200 rounded w-3/4"></div>;
    }
    if (content === "Waiting" || content === "Waiting...") {
      return <p className="text-gray-400 italic">Waiting for results...</p>;
    }
    // Render markdown
    return <div className="prose prose-sm max-w-none text-black" dangerouslySetInnerHTML={{ __html: marked.parse(content) as string }} />;
  };

  const getStatusColor = (content: string): "default" | "warning" | "success" | "danger" => {
    if (content === "Processing...") return "warning";
    if (content === "Waiting" || content === "Waiting...") return "default";
    if (content.includes("Error")) return "danger";
    return "success";
  };

  return (
    <div className="min-h-screen bg-white text-black p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-8">
        <header className="text-center space-y-2">
          <h1 className="text-4xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-violet-600">
             STT Model Comparison
          </h1>
          <p className="text-gray-500 tracking-widest text-sm font-semibold">
            GEMINI • OPENAI • ELEVENLABS
          </p>
        </header>

        <main className="space-y-8">
          {/* Upload Section */}
          <Card className="max-w-3xl mx-auto shadow-lg border border-gray-100">
            <CardHeader className="flex flex-col gap-1 pb-0">
                <h2 className="text-xl font-bold">Upload Audio</h2>
            </CardHeader>
            <CardBody className="gap-6">
                 {/* Drag & Drop Area */}
                 {!selectedFile ? (
                    <div
                        className={`
                            border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-all
                            ${isDragOver ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:border-gray-400 hover:bg-gray-50"}
                        `}
                        onClick={() => fileInputRef.current?.click()}
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                    >
                        <div className="text-4xl text-gray-400 mb-4">
                            <i className="fa-solid fa-cloud-arrow-up"></i>
                        </div>
                        <p className="text-gray-600 font-medium">
                            Drag & Drop audio file here or <span className="text-blue-600 underline">Browse</span>
                        </p>
                        <input
                            type="file"
                            ref={fileInputRef}
                            accept="audio/*"
                            hidden
                            onChange={(e) => e.target.files && handleFileSelect(e.target.files[0])}
                        />
                    </div>
                 ) : (
                    <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-200">
                        <div className="flex items-center gap-3">
                             <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600">
                                <i className="fa-solid fa-file-audio"></i>
                             </div>
                             <div>
                                <p className="font-semibold text-gray-900">{selectedFile.name}</p>
                                <p className="text-xs text-gray-500">{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</p>
                             </div>
                        </div>
                        {!isLoading && !taskId && (
                            <Button size="sm" color="danger" variant="light" onPress={() => setSelectedFile(null)}>
                                Remove
                            </Button>
                        )}
                    </div>
                 )}

                 <Divider />
                 
                 {/* Prompt Settings */}
                 <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <h3 className="font-semibold text-gray-700">STT Prompt Settings</h3>
                        <Checkbox 
                            isSelected={useDefaultPrompt} 
                            onValueChange={setUseDefaultPrompt}
                            size="sm"
                        >
                            Use Default Dental Prompt
                        </Checkbox>
                    </div>
                    <Textarea 
                        value={promptText}
                        onValueChange={setPromptText}
                        isDisabled={useDefaultPrompt}
                        minRows={4}
                        variant="bordered"
                        placeholder="Enter your instructions for the STT model..."
                        className="w-full"
                    />
                 </div>

                 {/* Action Buttons */}
                 {selectedFile && !isLoading && !taskId && (
                    <div className="flex justify-end pt-2">
                         <Button 
                            color="primary" 
                            size="lg" 
                            className="font-semibold shadow-lg shadow-blue-500/30"
                            onPress={handleUpload}
                            endContent={<i className="fa-solid fa-wand-magic-sparkles"></i>}
                        >
                            Start Analysis
                         </Button>
                    </div>
                 )}
            </CardBody>
          </Card>

          {/* Loading State */}
          {isLoading && (
            <div className="text-center py-12">
                <div className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent mb-4"></div>
                <p className="text-lg font-medium text-gray-700">Processing Audio...</p>
                <p className="text-sm text-gray-500">This may take several minutes for large files.</p>
            </div>
          )}

          {/* Results Section */}
          {(taskId || isLoading || processingStatus.gemini !== "Waiting") && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Gemini */}
                <Card className="h-[600px] shadow-sm border border-gray-200">
                    <CardHeader className="flex justify-between items-center border-b border-gray-100 px-6 py-4">
                        <div className="flex items-center gap-2 text-indigo-600 font-bold text-lg">
                            <i className="fa-brands fa-google"></i> Gemini 3 Pro
                        </div>
                        <Chip color={getStatusColor(processingStatus.gemini)} size="sm" variant="flat">
                            {processingStatus.gemini === "Processing..." ? "Processing" : (processingStatus.gemini.includes("Error") ? "Error" : (processingStatus.gemini === "Waiting" || processingStatus.gemini === "Waiting..." ? "Waiting" : "Done"))}
                        </Chip>
                    </CardHeader>
                    <CardBody className="overflow-y-auto p-6 bg-gray-50/50">
                        {renderContent(processingStatus.gemini)}
                    </CardBody>
                </Card>

                {/* OpenAI */}
                <Card className="h-[600px] shadow-sm border border-gray-200">
                    <CardHeader className="flex justify-between items-center border-b border-gray-100 px-6 py-4">
                        <div className="flex items-center gap-2 text-emerald-600 font-bold text-lg">
                            <i className="fa-solid fa-microchip"></i> OpenAI (GPT-4o)
                        </div>
                        <Chip color={getStatusColor(processingStatus.openai)} size="sm" variant="flat">
                           {processingStatus.openai === "Processing..." ? "Processing" : (processingStatus.openai.includes("Error") ? "Error" : (processingStatus.openai === "Waiting" || processingStatus.openai === "Waiting..." ? "Waiting" : "Done"))}
                        </Chip>
                    </CardHeader>
                    <CardBody className="overflow-y-auto p-6 bg-gray-50/50">
                        {renderContent(processingStatus.openai)}
                    </CardBody>
                </Card>

                {/* ElevenLabs */}
                <Card className="h-[600px] shadow-sm border border-gray-200">
                    <CardHeader className="flex justify-between items-center border-b border-gray-100 px-6 py-4">
                        <div className="flex items-center gap-2 text-pink-600 font-bold text-lg">
                            <i className="fa-solid fa-ear-listen"></i> ElevenLabs
                        </div>
                        <Chip color={getStatusColor(processingStatus.elevenlabs)} size="sm" variant="flat">
                            {processingStatus.elevenlabs === "Processing..." ? "Processing" : (processingStatus.elevenlabs.includes("Error") ? "Error" : (processingStatus.elevenlabs === "Waiting" || processingStatus.elevenlabs === "Waiting..." ? "Waiting" : "Done"))}
                        </Chip>
                    </CardHeader>
                    <CardBody className="overflow-y-auto p-6 bg-gray-50/50">
                        {renderContent(processingStatus.elevenlabs)}
                    </CardBody>
                </Card>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
