(() => {
    const status = (form, message, kind = "success") => {
        const target = form.querySelector(".form-status");
        if (!target) return;
        target.textContent = message;
        target.dataset.state = kind;
    };

    const validateText = (field, minimum, maximum) => {
        const value = field.value.trim();
        field.setCustomValidity(value.length < minimum || value.length > maximum
            ? `Enter between ${minimum} and ${maximum} characters.` : "");
    };

    const validateName = (field, maximum) => {
        const value = field.value.trim();
        field.setCustomValidity(value.length < 2 || value.length > maximum || !/^\p{L}[\p{L}\p{M} .'-]*$/u.test(value)
            ? "Enter a valid name using letters, spaces, apostrophes, periods, or hyphens." : "");
    };

    const sendForm = async (form, endpoint, payload) => {
        status(form, "Sending…", "pending");
        try {
            const response = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.message || "Please check your entries and try again.");
            form.reset();
            status(form, result.message || "Saved successfully.");
            return true;
        } catch (error) {
            status(form, error.message || "The server could not be reached. Start the app and try again.", "error");
            return false;
        }
    };

    const contact = document.querySelector("#contact-form");
    if (contact) {
        const dobField = contact.elements.dob;
        dobField.max = new Date().toISOString().slice(0, 10);
        contact.addEventListener("submit", async event => {
            event.preventDefault();
            [contact.elements.first_name, contact.elements.last_name].forEach(field => validateName(field, 50));
            validateText(contact.elements.message, 10, 1000);
            if (!contact.reportValidity()) return status(contact, "Please correct the highlighted fields.", "error");
            const payload = Object.fromEntries(new FormData(contact).entries());
            await sendForm(contact, "/api/messages", payload);
        });
    }

    const waiting = document.querySelector("#waiting-form");
    if (waiting) {
        waiting.addEventListener("submit", async event => {
            event.preventDefault();
            validateName(waiting.elements.customer_name, 80);
            const guests = Number(waiting.elements.guests.value);
            if (!Number.isInteger(guests) || guests < 1 || guests > 20) waiting.elements.guests.setCustomValidity("Choose between 1 and 20 guests.");
            else waiting.elements.guests.setCustomValidity("");
            if (!waiting.reportValidity()) return status(waiting, "Please correct the highlighted fields.", "error");
            await sendForm(waiting, "/api/waitlist", Object.fromEntries(new FormData(waiting).entries()));
        });
    }

    const cart = [];
    const summary = document.querySelector("#cart-summary");
    const renderCart = () => {
        if (!summary) return;
        if (!cart.length) { summary.textContent = "Your order is empty."; return; }
        summary.replaceChildren();
        const list = document.createElement("ul");
        cart.forEach(item => {
            const row = document.createElement("li");
            row.textContent = `${item.quantity} × ${item.name} (${item.unit_price} SAR)` +
                [item.milk, item.cup].filter(Boolean).map(value => ` · ${value}`).join("");
            list.append(row);
        });
        const total = cart.reduce((sum, item) => sum + item.quantity * item.unit_price, 0);
        summary.append(list, Object.assign(document.createElement("p"), { textContent: `Total: ${total} SAR` }));
    };

    document.querySelectorAll(".menu-card form").forEach(form => {
        form.addEventListener("submit", event => {
            event.preventDefault();
            if (!form.reportValidity()) return;
            const card = form.closest(".menu-card");
            const name = card.querySelector("h3").textContent.trim();
            const price = Number(card.querySelector("p:nth-of-type(2)").textContent.match(/[0-9]+/)[0]);
            const selected = field => form.querySelector(`input[name="${field}"]:checked`)?.value || "";
            cart.push({ name, unit_price: price, quantity: Number(form.elements.quantity.value), milk: selected("milk"), cup: selected("cup") });
            renderCart();
            const button = form.querySelector("button");
            button.textContent = "Added to Order";
            window.setTimeout(() => { button.textContent = "Add to Order"; }, 1300);
        });
    });

    const order = document.querySelector("#order-form");
    if (order) {
        order.addEventListener("submit", async event => {
            event.preventDefault();
            validateName(order.elements.customer_name, 80);
            if (!cart.length) return status(order, "Add at least one menu item before submitting.", "error");
            if (!order.reportValidity()) return status(order, "Please correct the highlighted fields.", "error");
            const ok = await sendForm(order, "/api/orders", {
                customer_name: order.elements.customer_name.value.trim(),
                phone: order.elements.phone.value.trim(),
                items: cart
            });
            if (ok) { cart.length = 0; renderCart(); }
        });
    }
})();
