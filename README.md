# yh-skills

Personal collection of reusable AI agent skills.

## Structure

Each skill lives in its own directory under `skills/`:

```text
skills/
└── example-skill/
    ├── SKILL.md
    ├── agents/
    │   └── openai.yaml
    ├── scripts/
    ├── references/
    └── assets/
```

Only `SKILL.md` is required. Add the other directories when the skill needs
UI metadata, executable helpers, reference material, or output assets.

## Conventions

- Name skill directories with lowercase letters, digits, and hyphens.
- Keep `SKILL.md` focused on essential workflows.
- Put detailed documentation in `references/`.
- Put deterministic or repeated operations in `scripts/`.
- Split a skill into its own repository only when it needs an independent
  release cycle, access control, or substantial standalone tooling.

