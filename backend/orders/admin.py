from django.contrib import admin
from django.db.models import Count

from .models import Order, OrderItem


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    fields = ('product', 'quantity', 'unit_price', 'subtotal')
    readonly_fields = ('subtotal',)
    autocomplete_fields = ('product',)
    extra = 0

    @admin.display(description='subtotal')
    def subtotal(self, item):
        return item.subtotal


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'created_at', 'status', 'item_count', 'total')
    list_display_links = ('id', 'user')
    list_filter = ('status', 'created_at')
    search_fields = ('user__username', 'user__email', 'user__first_name', 'user__last_name')
    list_select_related = ('user',)
    date_hierarchy = 'created_at'
    readonly_fields = ('created_at',)
    inlines = [OrderItemInline]

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(item_total=Count('items'))

    @admin.display(description='líneas', ordering='item_total')
    def item_count(self, order):
        return order.item_total
