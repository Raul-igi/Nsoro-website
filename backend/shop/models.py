"""
Database table for exchange rates.

Prices are stored in US dollars. To show them in a visitor's own currency, the shop
keeps the latest exchange rates (how many of each currency one US dollar buys) in one
row, refreshed about once a day (see shop/rates.py).
"""

from django.db import models


# One saved set of exchange rates, e.g. {"KES": 130.16, "EUR": 0.92, ...} per 1 USD.
class RateTable(models.Model):
    rates = models.JSONField()
    # When the rate service last updated these rates, and when we fetched them.
    source_updated_at = models.DateTimeField()
    fetched_at = models.DateTimeField(auto_now=True)

    # The newest set first.
    class Meta:
        ordering = ["-fetched_at"]

    def __str__(self):
        return f"Exchange rates from {self.source_updated_at:%Y-%m-%d %H:%M}"
