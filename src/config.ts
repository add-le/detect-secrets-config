export type Filter =
  | "detect_secrets.filters.allowlist.is_line_allowlisted"
  | "detect_secrets.filters.common.is_ignored_due_to_verification_policies"
  | "detect_secrets.filters.heuristic.is_indirect_reference"
  | "detect_secrets.filters.heuristic.is_likely_id_string"
  | "detect_secrets.filters.heuristic.is_lock_file"
  | "detect_secrets.filters.heuristic.is_not_alphanumeric_string"
  | "detect_secrets.filters.heuristic.is_potential_uuid"
  | "detect_secrets.filters.heuristic.is_prefixed_with_dollar_sign"
  | "detect_secrets.filters.heuristic.is_sequential_string"
  | "detect_secrets.filters.heuristic.is_swagger_file"
  | "detect_secrets.filters.heuristic.is_templated_secret";

export type Plugin =
  | "ArtifactoryDetector"
  | "AWSKeyDetector"
  | "AzureStorageKeyDetector"
  | "Base64HighEntropyString"
  | "BasicAuthDetector"
  | "CloudantDetector"
  | "DiscordBotTokenDetector"
  | "GitHubTokenDetector"
  | "GitLabTokenDetector"
  | "HexHighEntropyString"
  | "IbmCloudIamDetector"
  | "IbmCosHmacDetector"
  | "IPPublicDetector"
  | "JwtTokenDetector"
  | "KeywordDetector"
  | "MailchimpDetector"
  | "NpmDetector"
  | "OpenAIDetector"
  | "PrivateKeyDetector"
  | "PypiTokenDetector"
  | "SendGridDetector"
  | "SlackDetector"
  | "SoftlayerDetector"
  | "SquareOAuthDetector"
  | "StripeDetector"
  | "TelegramBotTokenDetector"
  | "TwilioKeyDetector";

/** Content of `detect-secrets.json`: each key is a long option of `detect-secrets scan`. */
export interface DetectSecretsConfig {
  /** Path or URL of the JSON schema, read by editors; never turned into a flag. */
  "$schema"?: string;
  "all-files"?: boolean;
  "base64-limit"?: number;
  "baseline"?: string;
  "disable-filter"?: Filter[];
  "disable-plugin"?: Plugin[];
  "exclude-files"?: string[];
  "exclude-lines"?: string[];
  "exclude-secrets"?: string[];
  "filter"?: string[];
  "force-use-all-plugins"?: boolean;
  "hex-limit"?: number;
  "list-all-plugins"?: boolean;
  "no-verify"?: boolean;
  "only-allowlisted"?: boolean;
  "only-verified"?: boolean;
  "plugin"?: string[];
  "slim"?: boolean;
  "string"?: string;
  "word-list"?: string;
}
