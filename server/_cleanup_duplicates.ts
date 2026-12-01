import { db } from './src/db';
import { extractionTasks, materialRecords, extractionResults, comparisonResults, uploadedFiles } from './src/db/schema';
import { eq, sql, inArray } from 'drizzle-orm';

/**
 * 清理重复任务：
 * 1. 找出每个originalFileName对应的所有任务
 * 2. 对每个文件名，只保留一个任务（优先保留已完成的，其次保留最早创建的）
 * 3. 删除其他重复任务及其关联数据
 */
async function cleanupDuplicateTasks() {
  console.log('🔍 开始分析重复任务...\n');

  // 获取所有任务，按文件名分组
  const allTasks = await db
    .select({
      id: extractionTasks.id,
      originalFileName: extractionTasks.originalFileName,
      status: extractionTasks.status,
      createdAt: extractionTasks.createdAt,
    })
    .from(extractionTasks)
    .orderBy(extractionTasks.createdAt);

  console.log(`总任务数: ${allTasks.length}`);

  // 按文件名分组
  const tasksByFile = new Map<string, typeof allTasks>();
  for (const task of allTasks) {
    const fileName = task.originalFileName || '__no_name__';
    if (!tasksByFile.has(fileName)) {
      tasksByFile.set(fileName, []);
    }
    tasksByFile.get(fileName)!.push(task);
  }

  console.log(`不同文件名数: ${tasksByFile.size}`);

  // 找出有重复的文件
  const duplicateFiles: [string, typeof allTasks][] = [];
  for (const [fileName, tasks] of tasksByFile) {
    if (tasks.length > 1) {
      duplicateFiles.push([fileName, tasks]);
    }
  }

  console.log(`有重复的文件数: ${duplicateFiles.length}`);

  // 统计重复任务数
  let totalDuplicateTasks = 0;
  for (const [, tasks] of duplicateFiles) {
    totalDuplicateTasks += tasks.length - 1;
  }
  console.log(`重复任务总数: ${totalDuplicateTasks}\n`);

  // 确定每个文件要保留的任务和要删除的任务
  const tasksToDelete: string[] = [];
  const tasksToKeep: string[] = [];

  for (const [fileName, tasks] of duplicateFiles) {
    // 排序：优先保留status=done的，然后是extracting/comparing，最后是pending
    // 同状态下，保留最早创建的
    const sorted = [...tasks].sort((a, b) => {
      const statusOrder: Record<string, number> = {
        done: 0,
        extracting: 1,
        comparing: 2,
        pending: 3,
        error: 4,
      };
      const orderA = statusOrder[a.status] || 99;
      const orderB = statusOrder[b.status] || 99;
      if (orderA !== orderB) return orderA - orderB;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

    // 保留第一个
    tasksToKeep.push(sorted[0].id);
    // 删除其余的
    for (let i = 1; i < sorted.length; i++) {
      tasksToDelete.push(sorted[i].id);
    }
  }

  console.log(`将保留 ${tasksToKeep.length} 个任务（每个文件一个）`);
  console.log(`将删除 ${tasksToDelete.length} 个重复任务\n`);

  // 统计将删除的各状态任务数
  const tasksToDeleteDetails = allTasks.filter(t => tasksToDelete.includes(t.id));
  const statusCounts: Record<string, number> = {};
  for (const t of tasksToDeleteDetails) {
    statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;
  }
  console.log('待删除任务状态分布:');
  for (const [status, count] of Object.entries(statusCounts)) {
    console.log(`  ${status}: ${count}`);
  }
  console.log();

  // 只删除pending状态的重复任务（其他状态的已经处理了一部分，删除可能有问题）
  const pendingToDelete = tasksToDeleteDetails.filter(t => t.status === 'pending').map(t => t.id);
  console.log(`只删除pending状态的重复任务: ${pendingToDelete.length} 个`);

  if (pendingToDelete.length === 0) {
    console.log('没有需要删除的pending重复任务。');
    return;
  }

  // 确认删除
  console.log('\n⚠️  即将删除以上pending重复任务及其关联数据...');
  console.log('等待5秒后开始...');
  
  // 分批删除（避免SQL参数过多）
  const BATCH_SIZE = 500;
  let deletedCount = 0;

  for (let i = 0; i < pendingToDelete.length; i += BATCH_SIZE) {
    const batch = pendingToDelete.slice(i, i + BATCH_SIZE);
    
    // 删除关联的 material records
    const recordsToDelete = await db
      .select({ id: materialRecords.id })
      .from(materialRecords)
      .where(inArray(materialRecords.taskId, batch));
    
    if (recordsToDelete.length > 0) {
      await db.delete(materialRecords).where(
        inArray(materialRecords.id, recordsToDelete.map(r => r.id))
      );
    }

    // 删除 extraction results
    const resultsToDelete = await db
      .select({ id: extractionResults.id })
      .from(extractionResults)
      .where(inArray(extractionResults.taskId, batch));
    
    if (resultsToDelete.length > 0) {
      await db.delete(extractionResults).where(
        inArray(extractionResults.id, resultsToDelete.map(r => r.id))
      );
    }

    // 删除 comparison results
    const compToDelete = await db
      .select({ id: comparisonResults.id })
      .from(comparisonResults)
      .where(inArray(comparisonResults.taskId, batch));
    
    if (compToDelete.length > 0) {
      await db.delete(comparisonResults).where(
        inArray(comparisonResults.id, compToDelete.map(r => r.id))
      );
    }

    // 删除任务本身
    await db.delete(extractionTasks).where(inArray(extractionTasks.id, batch));
    
    deletedCount += batch.length;
    console.log(`  已删除 ${deletedCount}/${pendingToDelete.length} 个任务`);
  }

  console.log(`\n✅ 清理完成！共删除 ${deletedCount} 个重复的pending任务`);

  // 清理后的统计
  const remainingTasks = await db
    .select({
      status: extractionTasks.status,
      count: sql<number>`count(*)`,
    })
    .from(extractionTasks)
    .groupBy(extractionTasks.status);

  console.log('\n清理后任务状态:');
  for (const s of remainingTasks) {
    console.log(`  ${s.status}: ${s.count}`);
  }
}

cleanupDuplicateTasks().catch(console.error);
