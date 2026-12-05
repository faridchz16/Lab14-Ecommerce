from rest_framework import serializers

from catalog.models import Product

from .models import Order, OrderItem


class OrderProductSerializer(serializers.ModelSerializer):
    """Minimal product data shown inside an order line."""

    image = serializers.ImageField(read_only=True, use_url=True)

    class Meta:
        model = Product
        fields = ['id', 'name', 'image']


class OrderItemSerializer(serializers.ModelSerializer):
    # Read: product summary. Write: only product_id and quantity.
    product = OrderProductSerializer(read_only=True)
    product_id = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.all(),
        source='product',
        write_only=True,
        error_messages={
            'required': 'Indica el producto.',
            'does_not_exist': 'El producto {pk_value} no existe.',
            'incorrect_type': 'El producto debe indicarse con su id numérico.',
        },
    )
    quantity = serializers.IntegerField(
        min_value=1,
        error_messages={'min_value': 'La cantidad debe ser al menos 1.'},
    )
    # Set by the server with the current price: any value sent is ignored.
    unit_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = OrderItem
        fields = ['id', 'product', 'product_id', 'quantity', 'unit_price', 'subtotal']


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = Order
        fields = ['id', 'created_at', 'status', 'status_display', 'total', 'items']
        # The client never decides the status or the total.
        read_only_fields = ['created_at', 'status', 'total']

    def validate_items(self, items):
        if not items:
            raise serializers.ValidationError('El pedido debe tener al menos un producto.')
        seen = set()
        for item in items:
            product = item['product']
            if product.pk in seen:
                raise serializers.ValidationError(
                    f'El producto «{product.name}» está repetido; indica una sola línea con la cantidad total.'
                )
            seen.add(product.pk)
        return items

    def create(self, validated_data):
        # Orders are created by OrderViewSet through services.place_order,
        # which locks the products and checks the stock.
        raise NotImplementedError('Usa orders.services.place_order().')
