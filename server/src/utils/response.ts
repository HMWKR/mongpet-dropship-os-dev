/**
 * 표준 API 응답 래퍼 — petshop 정합 ({ success, data?, error? }).
 */
import type { FastifyReply } from 'fastify';

export function sendSuccess<T>(reply: FastifyReply, data: T, status = 200): FastifyReply {
  return reply.status(status).send({ success: true, data });
}

export function sendCreated<T>(reply: FastifyReply, data: T): FastifyReply {
  return reply.status(201).send({ success: true, data });
}

export function sendPaginated<T>(
  reply: FastifyReply,
  items: T[],
  total: number,
  page: number,
  limit: number,
): FastifyReply {
  const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;
  return reply.send({ success: true, data: { items, total, page, limit, totalPages } });
}

/** 에러 본문 (reply.status(n).send(fail(...)) 형태로 사용). */
export function fail(code: string, message: string): { success: false; error: { code: string; message: string } } {
  return { success: false, error: { code, message } };
}
