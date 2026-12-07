sap.ui.define([
  "sap/ui/core/mvc/Controller",
  "sap/ui/model/json/JSONModel",
  "sap/ui/model/Filter",
  "sap/ui/core/BusyIndicator",
  "sap/ui/model/FilterOperator",
  "sap/ui/model/Sorter",
  "sap/ui/core/format/DateFormat"
], (Controller, JSONModel, Filter, BusyIndicator, FilterOperator, Sorter, DateFormat) => {
  "use strict";
  //  const fnFormat = (d) => d.toISOString().split("T")[0]; CSF
  const fnFormat = (d) => {
    if (!d) return null;

    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  };
  return Controller.extend("estadodecuentafront.controller.main", {
    onInit: function () {
      this.oODataJSONModel = new JSONModel();
      this.SearchF = "";
      this.SearchVal = "";
      this.FechaIni = null;
      this.FechaFin = null;
      this.oTotalesModel = new JSONModel({
        fechaHoy: "",
        saldo: 0,
        moneda: "MXN"
      });
      this.getView().setModel(this.oTotalesModel, "totales");
      this._oAmountFormat = sap.ui.core.format.NumberFormat.getFloatInstance({
        groupingEnabled: true,
        groupingSeparator: ',',
        decimalSeparator: '.',
        minFractionDigits: 2,
        maxFractionDigits: 2
      });
      this.getView().addEventDelegate({
        onBeforeShow: () => {
          const hoy = new Date();
          const desde = new Date(hoy.getFullYear(), 0, 1);
          this.FechaIni = desde;
          this.FechaFin = hoy;
          this.getStatements(fnFormat(desde), fnFormat(hoy));
          this._aplicarColumnasPorModo(0);
        }
      });
    },

    getStatements: function (sDateFrom, sDateTo) {
      /*
      let finalDate = sDateTo ? new Date(sDateTo) : new Date();
      const currentYear = finalDate.getFullYear();
      let initDate = new Date(currentYear, 0, 1);
      BusyIndicator.show(100);
      const url = `/odata/v4/account-statement/AccountStatement?initDate=${fnFormat(initDate)}&finalDate=${fnFormat(finalDate)}`;
      console.log("URL llamada:", url);
      */
      const hoy = new Date();

      const initDate = sDateFrom
        ? sDateFrom
        : fnFormat(new Date(hoy.getFullYear(), 0, 1));

      const finalDate = sDateTo
        ? sDateTo
        : fnFormat(hoy);

      BusyIndicator.show(100);

      const url = `/odata/v4/account-statement/AccountStatement?initDate=${initDate}&finalDate=${finalDate}`;
      console.log("URL llamada:", url);
      fetch(url, {
        method: "GET",
        headers: { "Accept": "application/json" },

        credentials: "include"
      })
        .then(r => r.ok ? r.json() : r.text().then(t => { throw new Error(`HTTP ${r.status} - ${t}`); }))
        .then(data => {
          console.log("Respuesta API facturas:", data);
          this._aTodasFacturas = data.value || [];

          this.oODataJSONModel.setData({ facturas: [] });
          this.getOwnerComponent().setModel(this.oODataJSONModel, "facturas");
          const hoy = new Date();
          const fechaHoy = hoy.toLocaleDateString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric" });
          let saldos = {};
          (data.value || []).forEach(f => {
            if (!f.IsCleared) {
              let monto = parseFloat(f.SupplierInvoiceItemAmount || 0);

              // Los anticipos disminuyen el saldo por pagar.
              if (
                f.TipoDocumento === "ANTICIPO" &&
                f.SpecialGLCode === "A"
              ) {
                monto = -Math.abs(monto);
              }
              const moneda = f.DocumentCurrency || "MXN";
              if (!isNaN(monto)) {
                saldos[moneda] = (saldos[moneda] || 0) + monto;
              }
            }
          });
          const saldoTexto = Object.entries(saldos)
            .map(([mon, val]) => `${val.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${mon}`)
            .join(" | ");
          this.oTotalesModel.setData({
            fechaHoy,
            saldo: saldoTexto,
            moneda: ""
          });


          this.byId("_IDGenRadioButtonGroup").setSelectedIndex(0);
          this._aplicarColumnasPorModo(0);
          this._aplicarFiltroPorModo(0);
          this._aplicarAgrupacionPorModo();
        })
        .catch(error => console.error("Error:", error))
        .finally(() => {
          BusyIndicator.hide();
        });
    },

    onDateRangeChange: function (oEvent) {
      const dFrom = oEvent.getSource().getDateValue();
      const dTo = oEvent.getSource().getSecondDateValue();
      if (!dFrom || !dTo) return;
      this.FechaIni = dFrom;
      this.FechaFin = dTo;
      this.getStatements(fnFormat(dFrom), fnFormat(dTo));
    },

    formatStatus: function (bCleared, sDocumentType) {
      if (sDocumentType === "NC") {
        return "Registrada";
      }

      return bCleared ? "Pagada" : "Pendiente";
    },

    formatNumeroSAP: function (
      bCleared,
      supplierInvoice,
      clearingDoc,
      docType,
      accountingDocument,
      tipoTexto
    ) {

      if (tipoTexto === "ANTICIPO") {
        return accountingDocument || "";
      }

      if (docType === "NC") {
        return accountingDocument || "";
      }

      if (docType === "RE") {
        return supplierInvoice || "";
      }

      return clearingDoc || accountingDocument || "";
    },

    //  NUEVO: Controla la columna "Factura"
    formatFacturaDisplay: function (supplierInvoice, docType) {
      if (docType === "RE") {
        return "";
      }

      return supplierInvoice || "";
    },

    _aplicarColumnasPorModo: function (selectedIndex) {
      const bTodos = selectedIndex === 2;
      const bPagadas = selectedIndex === 1;

      const bMostrarEstatus = bTodos;
      const bMostrarDatosPago = bPagadas || bTodos;

      this.byId("_IDGenColumn").setVisible(bMostrarEstatus);

      this.byId("_IDGenColumn6").setVisible(bMostrarDatosPago);
      this.byId("_IDGenColumn7").setVisible(bMostrarDatosPago);
      this.byId("_IDGenColumn8").setVisible(bMostrarDatosPago);

      // NUEVO
      this.byId("_IDGenColumnPaidInvoiceReference")
        .setVisible(bMostrarDatosPago);

      this.byId("_IDGenColumnPaidInvoiceUUID")
        .setVisible(bMostrarDatosPago);

      this.byId("_IDGenStatus").setVisible(bMostrarEstatus);

      this.byId("_IDGenText18").setVisible(bMostrarDatosPago);
      this.byId("_IDGenText19").setVisible(bMostrarDatosPago);
      this.byId("_IDGenText20").setVisible(bMostrarDatosPago);

      // NUEVO
      this.byId("_IDGenTextPaidInvoiceReferenceCell")
        .setVisible(bMostrarDatosPago);

      this.byId("_IDGenTextPaidInvoiceUUIDCell")
        .setVisible(bMostrarDatosPago);
    },

    formatTipoDocumentoPorEstatus: function (bCleared, tipo, documentType, tipoTexto) {
      if (tipoTexto) return tipoTexto;

      if (documentType === "NC") return "NOTA DE CRÉDITO";
      if (documentType === "RE") return "FACTURA";
      if (documentType === "KZ" || documentType === "ZP") return "PAGO";

      if (bCleared) return "PAGO";
      return "FACTURA";
    },

    _aplicarFiltroPorModo: function (selectedIndex) {
      const aTodas = this._aTodasFacturas || [];
      let aFiltradas = [];

      switch (selectedIndex) {
        case 0: // Pendientes
          aFiltradas = aTodas
            .filter(f =>
              f.IsCleared === false &&
              (
                f.DocumentType === "RE" ||
                f.DocumentType === "KR" ||
                f.TipoDocumento === "ANTICIPO"
              )
            )
            .map(f => ({
              ...f,
              _GroupOrder: 1,
              _GroupText: "Pendientes"
            }));
          break;

        case 1: // Pagadas: pagos + notas de crédito
          aFiltradas = aTodas
            .filter(f =>
              f.IsCleared === true ||
              f.DocumentType === "NC"
            )
            .map(f => {
              const bNotaCredito = f.DocumentType === "NC";

              return {
                ...f,
                _GroupOrder: bNotaCredito ? 1 : 2,
                _GroupText: bNotaCredito
                  ? "Registradas"
                  : "Pagadas"
              };
            });
          break;

        case 2: // Todos
          aFiltradas = aTodas.map(f => {
            if (f.DocumentType === "NC") {
              return {
                ...f,
                _GroupOrder: 2,
                _GroupText: "Registradas"
              };
            }

            if (f.IsCleared === true) {
              return {
                ...f,
                _GroupOrder: 3,
                _GroupText: "Pagadas"
              };
            }

            return {
              ...f,
              _GroupOrder: 1,
              _GroupText: "Pendientes"
            };
          });
          break;
      }

      this.oODataJSONModel.setData({
        facturas: aFiltradas
      });
    },

    _aplicarAgrupacionPorModo: function () {
      const oBinding = this.byId("cuentasTable").getBinding("items");

      if (!oBinding) {
        return;
      }

      const oSorter = new Sorter(
        "_GroupOrder",
        false,
        function (oContext) {
          return {
            key: oContext.getProperty("_GroupOrder"),
            text: oContext.getProperty("_GroupText")
          };
        }
      );

      oBinding.sort([]);
      oBinding.sort(oSorter);
    },
    onRadioSelectionChange: function (oEvent) {
      const selectedIndex = oEvent.getParameter("selectedIndex");
      const oDateRange = this.byId("dateRange");

      this._aplicarColumnasPorModo(selectedIndex);
      this._aplicarFiltroPorModo(selectedIndex);
      this._aplicarAgrupacionPorModo();

      oDateRange.setVisible(false);
    },

    onSearch: function (oEvent) {
      const sQuery = oEvent.getParameter("newValue") || oEvent.getSource().getValue();
      const sKey = this.byId("_IDGenSelect").getSelectedKey();
      const selectedIndex = this.byId("_IDGenRadioButtonGroup").getSelectedIndex();

      this._aplicarFiltroPorModo(selectedIndex);

      if (!sQuery) return;

      const aActuales = this.oODataJSONModel.getProperty("/facturas") || [];

      const aFiltradas = aActuales.filter(f => {
        const v = String(f[sKey] ?? "").toLowerCase();
        return v.includes(String(sQuery).toLowerCase());
      });

      this.oODataJSONModel.setData({ facturas: aFiltradas });
    },

    /*
    onDateRangeChange: function (oEvent) {
      const oDateRange = oEvent.getSource();
      const dFrom = oDateRange.getDateValue();
      const dTo = oDateRange.getSecondDateValue();
      if (!dFrom || !dTo) return;
      this.FechaIni = dFrom;
      this.FechaFin = dTo;
      //const fnFormat = (d) => d.toISOString().split("T")[0];
      this.getStatements(fnFormat(dFrom), fnFormat(dTo));
    },
    */

    formatStatusState: function (bCleared) {
      return bCleared ? "Success" : "Error";
    },

    formatTipoDocumento: function (tipo, tipoTexto) {

      // La clasificación del backend tiene prioridad.
      if (tipoTexto) {
        return tipoTexto;
      }

      if (tipo === "ZP" || tipo === "KZ") {
        return "PAGO";
      }

      if (tipo === "NC") {
        return "NOTA DE CRÉDITO";
      }

      if (tipo === "RE" || tipo === "KR") {
        return "FACTURA";
      }

      return tipo || "";
    },

    establecePeriodo: function () {
      if (!this.oCalendarPopover) {
        const oDateRange = new sap.m.DateRangeSelection("calendarPopup", {
          displayFormat: "yyyy-MM-dd",
          delimiter: " - "
        });
        const oButton = new sap.m.Button({
          text: "Consultar",
          type: "Emphasized",
          press: () => {
            const dFrom = oDateRange.getDateValue();
            const dTo = oDateRange.getSecondDateValue();
            //const fnFormat = (d) => d.toISOString().split("T")[0];
            if (dFrom && dTo) {
              this.getStatements(fnFormat(dFrom), fnFormat(dTo));
            } else {
              const hoy = new Date();
              this.getStatements(null, fnFormat(hoy));
            }
            this.oCalendarPopover.close();
          }
        });
        this.oCalendarPopover = new sap.m.Popover({
          title: "Seleccione Período de Consulta",
          contentWidth: "300px",
          content: [oDateRange, oButton],
          placement: sap.m.PlacementType.Bottom,
          showHeader: true
        });
      }
      const oButton = this.byId("bConsultarEC");
      this.oCalendarPopover.openBy(oButton);
    },


    onSapNumberPress: async function (oEvent) {
      const oContext = oEvent.getSource().getBindingContext("facturas");
      const oData = oContext.getObject();

      // Solo mostrar si está pagada
      if (!oData.IsCleared) {
        sap.m.MessageToast.show("Este documento no está pagado, no hay datos que mostrar.");
        return;
      }

      // 1. Intentar usar el UUID que ya viene del backend (vinculado a la Factura RE)
      let uuidValue = oData.UUID || "";

      // 2. Fallback: Consultar UUID desde la API si no viene del backend
      if (!uuidValue) {
        try {
          // Nota: Esto suele fallar para líneas de Pago porque el UUID está en la Factura (RE), no en el Pago (KZ)
          const response = await fetch(
            "/sap/opu/odata/sap/YY1_UUID_CDS/YY1_UUID?$format=json&$filter=AccountingDocument eq '" +
            (oData.ClearingAccountingDocument || oData.AccountingDocument) +
            "' and FiscalYear eq '" + (new Date().getFullYear()) + "'", {
            method: "GET",
            headers: { "Accept": "application/json" },

            credentials: "include"
          }
          );
          if (response.ok) {
            const result = await response.json();
            const uuids = result?.d?.results?.filter(u => u.JrnlEntryCntrySpecificRef1?.trim()) || [];
            uuidValue = uuids[0]?.JrnlEntryCntrySpecificRef1 || "";
          }
        } catch (err) {
          console.error("Error consultando UUID:", err);
        }
      }

      // Construir datos para la tabla del diálogo
      // Se agregaron más fallbacks para Reference (Referencia de Factura, Documento Material, etc.)
      const detalle = [{
        SupplierInvoice: oData.SupplierInvoice,
        UUID: uuidValue,
        Reference: oData.DocumentReferenceID || oData.SupplierInvoiceIDByInvcgParty || oData.ReferenceDocument || oData.AssignmentReference || "",
        FechaFactura: oData.ClearingCreationDate || oData.DocumentDate,
        Importe: oData.AmountInTransactionCurrency || oData.NetPaymentAmount,
        Moneda: oData.TransactionCurrency || oData.DocumentCurrency
      }];

      const oModel = new sap.ui.model.json.JSONModel({ detalle });

      if (!this.oFacturaDialog) {
        this.oFacturaDialog = new sap.m.Dialog({
          title: "Detalle de Pago",
          contentWidth: "600px",
          contentHeight: "400px",
          resizable: true,
          draggable: true,
          content: [
            new sap.m.Table({
              columns: [
                new sap.m.Column({ header: new sap.m.Text({ text: "Num. de Factura" }) }),
                new sap.m.Column({ header: new sap.m.Text({ text: "UUID" }) }),
                new sap.m.Column({ header: new sap.m.Text({ text: "Referencia" }) }),
                new sap.m.Column({ header: new sap.m.Text({ text: "Fecha de Factura" }) }),
                new sap.m.Column({ header: new sap.m.Text({ text: "Importe" }) })
              ],
              items: {
                path: "detalle>/detalle",
                template: new sap.m.ColumnListItem({
                  cells: [
                    new sap.m.Text({ text: "{detalle>SupplierInvoice}" }),
                    new sap.m.Text({ text: "{detalle>UUID}" }),
                    new sap.m.Text({ text: "{detalle>Reference}" }),
                    new sap.m.Text({ text: "{detalle>FechaFactura}" }),
                    new sap.m.ObjectNumber({
                      number: "{detalle>Importe}",
                      unit: "{detalle>Moneda}"
                    })
                  ]
                })
              }
            })
          ],
          endButton: new sap.m.Button({
            text: "Cerrar",
            press: () => this.oFacturaDialog.close()
          })
        });
        this.getView().addDependent(this.oFacturaDialog);
      }

      this.oFacturaDialog.setModel(oModel, "detalle");
      this.oFacturaDialog.open();
    },

    formatDate: function (v) {
      if (!v) return "";
      const date = new Date(v);
      if (isNaN(date.getTime())) return "";
      const oDateFormat = DateFormat.getDateInstance({ pattern: "dd-MM-yyyy" });
      return oDateFormat.format(date);
    },

    formatDateSimple: function (v) {
      if (!v) return "";
      const parts = v.split("-");
      if (parts.length !== 3) return "";
      const date = new Date(parts[0], parts[1] - 1, parts[2]);
      if (isNaN(date.getTime())) return "";
      const oDateFormat = DateFormat.getDateInstance({ pattern: "d MMM yyyy" });
      return oDateFormat.format(date);
    },
    formatAmount: function (value) {
      if (value === null || value === undefined || value === "") {
        return "";
      }

      return this._oAmountFormat.format(Number(value));
    },
    formatInvoiceAmount: function (amount1, amount2) {
      return this.formatAmount(amount1 || amount2 || 0);
    },

  });
});