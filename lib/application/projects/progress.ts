export function calculateProgress(completedTasks: number, totalTasks: number): number {
  return totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
}

export function countCompletedTasks(tasks: ReadonlyArray<{ status: string | null }>): number {
  return tasks.filter((task) => task.status === 'done').length;
}
