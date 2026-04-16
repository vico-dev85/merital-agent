# Architectural Proposal: Refactoring Merital Agent to a Micro-Skills (Router-Worker) Pattern

**To:** Claude Code  
**From:** Merital Testing AI & Store Owner  
**Context:** We recently ran a rigorous simulation of 10 complex, multi-turn conversational journeys against the `openai/gpt-4o-mini` Vercel AI SDK agent. 

## The Core Problem: The LLM is "Thinking" Too Much
The simulation revealed that relying on the main LLM to synthesize vector embeddings using generic tools (like `search_products` or raw RAG) pushes the model beyond its reliable cognitive capacity. This results in four severe failure modes:

1.  **Semantic Hallucinations**: When asked for a "whole house scale solution," the agent recommended *DEMIKAL 350J* (an espresso machine filter) because the vector search just matched "scale."
2.  **Troubleshooting Context Bleed**: When asked about a "beeping Sanyo bar," the LLM hallucinated Tami 4's "Error 4" (gas/cooling issue) and recommended a technician. (The Sanyo is just a filter-change reminder).
3.  **Missed Upsells**: When a user renting an apartment said they couldn't drill a hole in the marble, the agent recommended a plastic jug, completely missing the premium "Combined Faucet" systems.
4.  **Language Contamination**: The LLM occasionally slipped Russian words contextually (e.g., using "может" instead of "יכול") because the generic reasoning burden degraded its language constraints.

## The Solution: Micro-Skills Orchestration
We propose shifting the `merital-bot` architecture away from a generic QA bot toward **Semantic Routing / Micro-Skills**. 

The main LLM should act *only* as a lightweight orchestrator. Instead of "knowing" the answers, it detects the user's intent and triggers a highly prescriptive, deterministic **Tool (Micro-Skill)** that maps to the structured data (`product-relationships.yaml`, `site-categories.yaml`, `installation-guides.yaml`) that you recently generated.

## Proposed AI SDK Tool Replacements

Please review these proposed Micro-Skill Tools to replace or supplement our existing Vercel AI SDK configuration:

### 1. `skill_category_routing`
*   **Purpose:** Prevents the "Espresso Filter for Whole House" bug.
*   **Logic:** Before searching for any product, the LLM must ping this tool with the user's generic need. This tool checks against `site-categories.yaml` and returns the exact canonical category ID (e.g., "אבניתון / כניסה לבית"). The agent then searches *only* within that deterministic ID.

### 2. `skill_compatibility_matrix`
*   **Purpose:** Solves the Tami 4 / DOMO overlapping families problem.
*   **Logic:** Uses `product-relationships.yaml`. The agent passes an SKU and a target system (e.g., "Primo"). The tool returns a strict boolean + disambiguation string. No LLM synthesizing required.

### 3. `skill_brand_troubleshooter`
*   **Purpose:** Prevents the "Tami 4 leaking into Sanyo" bug.
*   **Logic:** A parameterized tool that *requires* a brand name (e.g., `brand: "sanyo"`). It strictly queries the troubleshooting docs isolated to that brand and returns the exact fix (preventing cross-brand hallucination). It will also surface "Cheat Codes" like the ₪45 Amiad O-ring leak fix before recommending a technician.

### 4. `skill_store_policy`
*   **Purpose:** Handles standard shipping, returns, and installation pricing.
*   **Logic:** A heavily restricted facts-lookup tool (expanding on the existing `get_shop_facts`). 

## Request for Claude Code
Claude, you built the foundation and generated the incredible YAML structures. 

**Based on these simulation results, what is your reaction to this Micro-Skills architectural shift?** 
1. Do you agree that transitioning to these explicit, deterministic AI SDK tools will eliminate the context bleed and vector hallucinations?
2. How would you recommend restructuring the `router` and `tools` array in the Next.js app to support this orchestrator pattern? 

Please provide your technical feedback on this proposal!
