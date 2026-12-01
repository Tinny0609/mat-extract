import { FastifyInstance } from 'fastify';
import { db } from '../db';
import { promptTemplates } from '../db/schema';
import { v4 as uuidv4 } from 'uuid';
import { eq } from 'drizzle-orm';

export async function promptRoutes(fastify: FastifyInstance) {
  fastify.get('/api/prompts', async () => {
    const prompts = await db.select().from(promptTemplates).orderBy(promptTemplates.createdAt);
    return {
      prompts: prompts.map(p => ({ ...p, isDefault: p.isDefault === 1 })),
    };
  });

  fastify.post('/api/prompts', async (request, reply) => {
    const body = request.body as { name: string; system_prompt: string; user_prompt_template: string; is_default?: boolean };

    const id = uuidv4();
    
    await db.insert(promptTemplates).values({
      id,
      name: body.name,
      systemPrompt: body.system_prompt,
      userPromptTemplate: body.user_prompt_template,
      isDefault: body.is_default ? 1 : 0,
    });

    return reply.status(201).send({ id });
  });

  fastify.put('/api/prompts/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as { name?: string; system_prompt?: string; user_prompt_template?: string; is_default?: boolean };

    await db.update(promptTemplates).set({
      ...(body.name && { name: body.name }),
      ...(body.system_prompt && { systemPrompt: body.system_prompt }),
      ...(body.user_prompt_template && { userPromptTemplate: body.user_prompt_template }),
      ...(body.is_default !== undefined && { isDefault: body.is_default ? 1 : 0 }),
      updatedAt: new Date().toISOString(),
    }).where(eq(promptTemplates.id, id));

    return reply.send({ success: true });
  });

  fastify.delete('/api/prompts/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    await db.delete(promptTemplates).where(eq(promptTemplates.id, id));
    return reply.status(204).send();
  });
}