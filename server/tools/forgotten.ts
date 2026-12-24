import type { Migration } from '../core/schema.ts';

/**
 * Forgetting a memory also takes its words out of the questions and tool calls that carried it: those tables are plain, so the text is really gone.
 * The activity log is sealed row by row and refuses changes, which is what makes tampering show. Its rows stay as they are;
 * their numbers go into `audit_hidden`, and the log view leaves out what they say. Only rows written by the memory tools can be hidden.
 * A trigger does it, so every way to forget counts: the page, the tool, undo and "forget everything".
 */
const TOOLS = `('remember','forget','memory_search')`, gone = 'forgotten';
/** The text as it stands inside JSON, without the quotes around it. */
const inJson = 'substr(json_quote(old.text),2,length(json_quote(old.text))-2)';
export const forgottenMigration: Migration = { id: 'tools-forgotten-1', sql: `
  create table audit_hidden(seq integer primary key) without rowid;
  create index audit_memory on audit(seq) where tool in ${TOOLS};
  create trigger memory_forgotten after delete on memories when length(old.text)>0 begin
    insert or ignore into audit_hidden select seq from audit where tool in ${TOOLS} and (instr(body, ${inJson})>0 or (length(old.quote)>7 and instr(body, substr(json_quote(old.quote),2,length(json_quote(old.quote))-2))>0));
    update approvals set preview='(${gone})', args='{}' where tool in ${TOOLS} and status<>'pending' and (instr(preview, old.text)>0 or instr(args, ${inJson})>0);
    update tool_calls set preview=case when instr(preview, old.text)>0 then '(${gone})' else preview end, summary=case when instr(summary, substr(old.text,1,80))>0 then '(${gone})' else summary end where name in ${TOOLS} and (instr(preview, old.text)>0 or instr(summary, substr(old.text,1,80))>0);
  end;` };
