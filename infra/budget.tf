# Emails the owner before AWS passes what overlap should cost a month. The whole stack is meant to
# stay under US$50; AWS is about US$40 of that (RDS, the two Fargate tasks, storage), and
# Cloudflare, Temporal Cloud and Twilio bill apart, so those are checked by hand.
# An alert only: nothing is stopped. AWS's first two budgets are free.

resource "aws_budgets_budget" "monthly" {
  name         = "overlap-monthly"
  budget_type  = "COST"
  limit_amount = "40"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  # Spent 80% of it already: time to look.
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_email]
  }

  # On course to pass it by the month's end. AWS needs about five weeks of bills before it
  # forecasts, so the alert above is the one that works first.
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.budget_email]
  }
}
