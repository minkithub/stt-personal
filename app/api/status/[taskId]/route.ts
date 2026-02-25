
import { NextRequest, NextResponse } from "next/server";
import { resultsStore } from "@/lib/store";

export async function GET(
  request: NextRequest,
  { params }: { params: { taskId: string } }
) {
  // Await params if using Next.js 15+, but for now standard destructuring works usually.
  // Actually in Next 15 params is async.
  // Let's add 'await params' logic if it is a promise, or just access it.
  // To be safe for generic Next.js app:
  
  const { taskId } = await Promise.resolve(params); 

  const status = resultsStore[taskId];

  if (!status) {
    return NextResponse.json({ message: "Task not found" }, { status: 404 });
  }

  return NextResponse.json(status);
}
