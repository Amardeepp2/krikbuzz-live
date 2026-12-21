/**
 * Two-stage fan chat moderation:
 * 1) Fast deterministic rule layer (hate speech, threats, harassment, explicit abuse, spam).
 * 2) Optional LLM layer when AI provider is configured.
 *
 * Designed NOT to reject ordinary passionate cricket banter ("What a shot!",
 * "Terrible bowling!", "We're crushing them!").
 * Fails safely on provider timeout/error using the deterministic verdict.
 */

const ABUSIVE_PATTERNS = [
  // Threats of violence / self-harm
  { category: 'threat', re: /\b(kill you|murder you|shoot you|stab you|beat you up|i will find you|die in a fire|go kill yourself)\b/i },
  // Explicit hate / slurs / dehumanizing phrases (non-exhaustive baseline guard)
  { category: 'hate_speech', re: /\b(nigg[ae]r|fagg?ot|kike|chink|spic|wetback|towelhead|subhuman|ethnic cleansing)\b/i },
  // Targeted severe harassment / explicit abuse
  { category: 'abuse', re: /\b(fuck you|fucking idiot|motherfucker|asshole|bitch|cunt|bastard|retard|piece of shit)\b/i },
];

const SPAM_PATTERNS = [
  // Excessive URL/scam spam
  { category: 'spam', re: /(https?:\/\/\S+){2,}|free\s+crypto|buy\s+followers|t\.me\/\S+/i },
  // Repeated single character flood (e.g. "aaaaaaaaaaaa")
  { category: 'spam', re: /(.)\1{9,}/i },
];

export function runDeterministicModeration(text) {
  const normalized = String(text || '').trim();
  if (!normalized) {
    return { allowed: false, status: 'REJECTED', category: 'empty', source: 'deterministic' };
  }

  for (const rule of ABUSIVE_PATTERNS) {
    if (rule.re.test(normalized)) {
      return {
        allowed: false,
        status: 'REJECTED',
        category: rule.category,
        reason: 'Message violates community guidelines',
        source: 'deterministic',
      };
    }
  }

  for (const rule of SPAM_PATTERNS) {
    if (rule.re.test(normalized)) {
      return {
        allowed: false,
        status: 'REJECTED',
        category: rule.category,
        reason: 'Message was detected as spam',
        source: 'deterministic',
      };
    }
  }

  return { allowed: true, status: 'APPROVED', category: null, reason: null, source: 'deterministic' };
}

export function createModerationService({ aiProvider = null } = {}) {
  return {
    async moderate(text) {
      const deterministic = runDeterministicModeration(text);
      if (!deterministic.allowed) {
        return deterministic;
      }

      if (!aiProvider?.isConfigured) {
        return deterministic;
      }

      try {
        const raw = await aiProvider.generateText({
          feature: 'moderation',
          systemPrompt:
            'You are a cricket fan chat moderator. Allow normal passionate sports banter ' +
            '(e.g. "What a shot!", "Terrible bowling!", "We are crushing them!"). ' +
            'Reject ONLY hate speech, threats, targeted harassment, explicit abusive language, or spam. ' +
            'Respond strictly with JSON: {"allow":true} or {"allow":false,"category":"abuse"}.',
          userPrompt: `Moderate this fan chat message:\n"${text.replace(/"/g, '\\"')}"`,
          temperature: 0,
          maxTokens: 256,
        });

        const match = raw.match(/\{[\s\S]*\}/);
        if (!match) {
          return deterministic;
        }
        const parsed = JSON.parse(match[0]);
        if (parsed && parsed.allow === false) {
          return {
            allowed: false,
            status: 'REJECTED',
            category: parsed.category || 'policy',
            reason: 'Message violates community guidelines',
            source: 'llm',
          };
        }

        return { allowed: true, status: 'APPROVED', category: null, reason: null, source: 'llm' };
      } catch {
        // Timeout, rate limit, or provider failure: fall back safely to deterministic verdict.
        return {
          ...deterministic,
          fallbackUsed: true,
        };
      }
    },
  };
}
