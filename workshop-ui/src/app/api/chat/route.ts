import { NextRequest, NextResponse } from 'next/server';
import { getAppSessionFromRequest, getChatSession, validateAppSession } from '@/lib/session';
import { randomUUID } from 'crypto';
import '@/lib/files';
import { trace, Span } from '@opentelemetry/api';
import { getExerciseByNameWithResponse } from '@/lib/exercise-file-manager';
import { executePython } from './codeExecutionTool';
import { runOpenAI } from './openaiRunner';
import { decrypt, encrypt } from '@/lib/encryption';
import { buildSystemPrompt, getDataFilePaths, readWelcomeMessage } from '@/lib/chat-context';

const tracer = trace.getTracer('ai-workshop-chat');

/**
 * @route   POST /api/chat
 * @desc    Send a chat message
 * @body    { message: string, encryptedPreviousResponseId: string | undefined }
 * @urlParam exercise: string
 * @response 200 { response: string } or 400 { error: string }
 * @access  Protected (any authenticated user/workshop)
 */
export async function POST(request: NextRequest) {
  try {
    // Validate authentication
    const response = NextResponse.next();
    const appSession = await getAppSessionFromRequest(request, response);
    if (!await validateAppSession(appSession)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get body payload and query string parameters
    const { message, encryptedPreviousResponseId } = await request.json();
    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }
    const exercise = request.nextUrl.searchParams.get('exercise');
    if (!exercise) {
      return NextResponse.json({ error: 'Exercise parameter is required' }, { status: 400 });
    }

    const exerciseResult = await getExerciseByNameWithResponse(exercise);
    if (!exerciseResult.success) {
      return exerciseResult.error;
    }

    const exerciseData = exerciseResult.value;

    // Get or create session ID
    const session = await getChatSession();
    let sessionId = session.sessionId;

    if (!sessionId) {
      sessionId = randomUUID();
      session.sessionId = sessionId;
      await session.save();
    }

    let previousResponseId: string | undefined = undefined;
    if (encryptedPreviousResponseId) {
      try {
        previousResponseId = decrypt(encryptedPreviousResponseId, Buffer.from(process.env.PREVIOUS_RESPONSE_ID_SECRET!, 'hex'));
      } catch {}
    }

    const systemPrompt = await buildSystemPrompt(exerciseData);

    return await tracer.startActiveSpan('generating_response', async (span: Span) => {
      // Create encoder outside the stream
      const encoder = new TextEncoder();

      const welcomeMessage = await readWelcomeMessage(exerciseData);

      // Stream immediately as chunks arrive
      const stream = new ReadableStream({
        async start(controller) {
          try {
            const newPreviousResponseId = await runOpenAI(
              message,
              systemPrompt,
              previousResponseId,
              (delta) => {
                const data = JSON.stringify({ delta });
                controller.enqueue(encoder.encode(`data: ${data}\n\n`));
              },
              welcomeMessage,
              true,
              async (script) => {
                const result = await executePython(
                  script,
                  getDataFilePaths(exerciseData),
                  sessionId
                );
                return JSON.stringify(result);
              },
            );

            // Update session with new response ID
            // Encrypt previousResponseId before sending to client
            let encryptedResponseId = encrypt(newPreviousResponseId, Buffer.from(process.env.PREVIOUS_RESPONSE_ID_SECRET!, 'hex'));

            const data = JSON.stringify({ encryptedResponseId });
            controller.enqueue(encoder.encode(`data: ${data}\n\n`));

            controller.enqueue(encoder.encode(`data: [DONE]\n\n`));
          } catch (error) {
            console.error('Error in chat stream:', error);
            const errorData = JSON.stringify({
              delta: 'Sorry, there was an error processing your message.',
            });
            controller.enqueue(encoder.encode(`data: ${errorData}\n\n`));
            controller.enqueue(encoder.encode(`data: [DONE]\n\n`));
          } finally {
            controller.close();
            span.end();
          }
        }
      });

      return new NextResponse(stream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        },
      });
    });
  } catch (error) {
    console.error('Error in chat API:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
