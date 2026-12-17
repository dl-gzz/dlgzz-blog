import { canAccessHermesAdmin } from '@/lib/hermes-admin-access';
import { getSession } from '@/lib/server';
import {
  getWorkerInstanceForUser,
  serializeEmployeeVersion,
  serializeWorkerInstance,
} from '@/lib/workers';
import { type NextRequest, NextResponse } from 'next/server';

interface RouteContext {
  params: Promise<{
    instanceId: string;
  }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return NextResponse.json(
      {
        success: false,
        code: 'UNAUTHORIZED',
        error: '请先登录后再查看数字员工实例',
      },
      { status: 401 }
    );
  }

  const { instanceId } = await context.params;
  const allowAdmin = canAccessHermesAdmin(session.user);
  const target = await getWorkerInstanceForUser(instanceId, userId, {
    allowAdmin,
  });

  if (!target) {
    return NextResponse.json(
      {
        success: false,
        code: 'WORKER_INSTANCE_NOT_FOUND',
        error: '数字员工实例不存在',
      },
      { status: 404 }
    );
  }

  return NextResponse.json({
    success: true,
    instance: await serializeTarget(target),
  });
}

async function serializeTarget(
  target: NonNullable<Awaited<ReturnType<typeof getWorkerInstanceForUser>>>
) {
  return {
    ...(await serializeWorkerInstance(target.instance)),
    employee: {
      id: target.employee.id,
      name: target.employee.name,
      responsibility: target.employee.responsibility,
      suitableTasks: target.employee.suitableTasks,
      solvesProblem: target.employee.solvesProblem,
      monthlyAmount: target.employee.monthlyAmount,
      currency: target.employee.currency,
    },
    version: serializeEmployeeVersion(target.version),
  };
}
