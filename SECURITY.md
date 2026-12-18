# Security Policy

## Reporting a Vulnerability

Please do not open public issues for security vulnerabilities.

Report vulnerabilities through one of these channels:

- GitHub Security Advisories for this repository
- Direct contact with repository maintainers

Include:

- A clear description of the issue
- Steps to reproduce
- Impact assessment
- Suggested remediation (if available)

## Scope

Security reports are especially valuable for:

- Authentication and authorization logic
- API endpoint abuse and injection risks
- Dependency vulnerabilities
- Secrets exposure
- Data privacy leaks involving health data

## Response Expectations

- Initial triage target: within 72 hours
- Status updates during investigation and fix
- Coordinated disclosure after a patch is available

## Security review guidelines

- Use synthetic measurements and keep health records out of telemetry and model traces.
- Check that changes preserve access controls and keep each user's data isolated. For permission changes, look for tests covering both allowed and denied requests.
- Check how new inputs reach file operations, queries, rendered output, and external services. Use the project's validation and safe handling patterns.
- Keep credentials and personal data out of logs, examples, fixtures, and build artifacts. Review changes to dependencies and CI permissions for unnecessary access.
- Use synthetic data for verification. If a finding involves sensitive information, describe the impact privately through the project's reporting process and omit confidential details from public comments.
