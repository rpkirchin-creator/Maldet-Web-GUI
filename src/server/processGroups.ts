import fs from 'node:fs';

export interface ProcessIdentity {
  pid: number;
  startTime: string;
}

function readLiveProcess(pid: number): (ProcessIdentity & { groupId: number }) | null {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const end = stat.lastIndexOf(')');
    if (end < 0) throw new Error(`Invalid process status for PID ${pid}.`);
    const fields = stat.slice(end + 2).split(' ');
    if (fields.length < 20) throw new Error(`Incomplete process status for PID ${pid}.`);
    if (fields[0] === 'Z' || fields[0] === 'X') return null;
    return { pid, groupId: Number(fields[2]), startTime: fields[19] };
  } catch (err) {
    if (err instanceof Error && 'code' in err && (err.code === 'ENOENT' || err.code === 'ESRCH')) {
      return null;
    }
    throw err;
  }
}

export function isLiveGroupMember(pid: number, groupId: number): boolean {
  return readLiveProcess(pid)?.groupId === groupId;
}

export function listLiveGroupMembers(groupId: number): ProcessIdentity[] {
  const members: ProcessIdentity[] = [];
  for (const name of fs.readdirSync('/proc')) {
    if (!/^[1-9][0-9]*$/.test(name)) continue;
    const member = readLiveProcess(Number(name));
    if (member?.groupId === groupId) {
      members.push({ pid: member.pid, startTime: member.startTime });
    }
  }
  return members;
}
