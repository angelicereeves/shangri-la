import type { ScheduleAssignmentInformation } from '@/features/schedule/hooks/useScheduleAssignments';
import type { DateKey } from '@/types/common';
import AssignmentCard, {type AssignmentAction} from './AssignmentCard';
export default function AssignmentList({items,today,onAction}:{items:ScheduleAssignmentInformation[];today:DateKey;onAction:(action:AssignmentAction,information:ScheduleAssignmentInformation)=>void}){return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{items.map(item=><AssignmentCard key={item.assignment.id} information={item} today={today} onAction={onAction}/>)}</div>}
