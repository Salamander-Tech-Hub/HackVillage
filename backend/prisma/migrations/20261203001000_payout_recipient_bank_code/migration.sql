-- Bank accounts need the bank's code before Paystack can create a recipient.
ALTER TABLE "PayoutRecipient" ADD COLUMN "bankCode" TEXT;
