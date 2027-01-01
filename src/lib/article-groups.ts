import {z} from 'zod';
export const groups=['AI','独特品味','独家技艺','独立项目','独白'] as const;
export const collections=['WorkBuddy','智能助手','AI 设计','配色','排版','独立生意','独立开发','产品实践','项目复盘'];
export const grouping=z.object({section:z.enum(groups),series:z.string().trim().min(1).max(40)}).strict();
export type Grouping=z.infer<typeof grouping>;
export function keywords(a:{grouping?:Grouping;tags:string[]}){
 return a.grouping?[a.grouping.section,a.grouping.series,...a.tags]:a.tags;
}
