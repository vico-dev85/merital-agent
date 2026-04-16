# Voice Training Notes — Merital Agent

**Purpose**: Your native Hebrew ear, captured as structured feedback. Each entry becomes either a few-shot example in `persona.ts`, a new criterion for the LLM-as-judge, or a prompt rule.

**How to use**: After testing the bot (manually or via regression), add entries below for any turn that felt wrong, could be better, or was surprisingly good. Then tell me **"update voice from notes"** and I'll batch-integrate them into the agent.

**Format**: each entry follows the same template. Hebrew content in the quotes, English meta is fine for the surrounding context. Be as brief or detailed as you want — one-line entries are valid.

---

## Entry template (copy this)

```
## Entry [N]
**Context**: [which journey / turn / scenario]
**User said**: [the Hebrew message you typed]
**Bot said**: [the Hebrew response the bot gave]
**Rating**: BAD | OK | GOOD
**Issue** (if not GOOD): [what's wrong — one sentence]
**How I would say it**: [your rewrite in Hebrew — the "correct" voice]
**Rule I'd extract** (optional): [general lesson if applicable]
```

---

## Entries

(Add your entries below this line. You can delete this section header and just start writing.)


## Entry 1
**Context**: 
**User said**: 
**Bot said**: 
**Rating**: 
**Issue**: 
**How I would say it**: 
**Rule I'd extract**: 


## Entry 2
**Context**: 
**User said**: 
**Bot said**: 
**Rating**: 
**Issue**: 
**How I would say it**: 
**Rule I'd extract**: 


## Entry 3
**Context**: 
**User said**: 
**Bot said**: 
**Rating**: 
**Issue**: 
**How I would say it**: 
**Rule I'd extract**: 


---

## Standing preferences (things that apply to ALL responses)

Write here any general tone rules you want the bot to follow that aren't specific to a single turn. Examples:
- "Never say 'אני מתנצל' unless there's a real mistake"
- "Always end with a question that moves the conversation forward, unless it's a goodbye"
- "When recommending products, never list more than 2 at a time"
- "Use first-person singular 'אני' not plural 'אנחנו'"

(Add yours here:)

- 
- 
- 

---

## After you've added ~5 entries

Tell me **"update voice from notes"** and I'll:
1. Parse each entry
2. Add new few-shot examples to `webapp/lib/agents/tenants/merital/persona.ts`
3. Update LLM-as-judge criteria if you added `Rule I'd extract`
4. Add standing preferences as prompt rules if applicable
5. Remove or archive processed entries so this file stays focused on "what's next"
6. Re-run the regression to verify nothing regressed
7. Report back what changed
